#pragma once
#include <atomic>
#include <usb/usb_host.h>
#include "mini_voice.h"

// A single, explicit USB host session. All client and transfer callbacks run
// on the host task. The application consumes bounded 25 ms blocks only.
namespace mini {
enum Link { WAIT_RX, DESCRIPTOR, CLOCK, SET_ALT, STREAM, NO_RAM, NO_HOST,
            WRONG_RX, BAD_FORMAT, BAD_RATE, ALT_ERROR, PIPE_ERROR, UNPLUGGED };
static const char *linkText(Link s) {
    static const char *const labels[]={"PLUG RX","USB","CLOCK","ALT","LIVE","RAM",
        "USB ERROR","WRONG RX","FORMAT","RATE","ALT ERR","PIPE","UNPLUGGED"};
    return labels[unsigned(s)];
}
static std::atomic<Link> link{WAIT_RX};
static std::atomic<uint32_t> frames{0}, lost{0}, lastGood{0};
static QueueHandle_t blocks;
static usb_host_client_handle_t client;
static usb_device_handle_t device;
static usb_transfer_t *ctrl;
static uint8_t address;
static bool complete;
static Converter converter;
static Block partial;
static unsigned have;

// This is the controller's attach/enable state, not a VBUS voltage reading.
extern "C" unsigned mini_port_sample();
enum Port : unsigned {
    ATTACHED=1, ENABLED=2, SEEN=4, WAS_ENABLED=8, HOST_UP=16, BY_LIST=32
};
static std::atomic<unsigned> portState{0};

static void samplePort(unsigned sample) {
    unsigned state=portState.load() & (SEEN|WAS_ENABLED|BY_LIST);
    if(sample & ATTACHED) state|=SEEN;
    if(sample & ENABLED) state|=WAS_ENABLED;
    portState=HOST_UP | state | (sample & (ATTACHED|ENABLED));
}

// When the client receives no NEW_DEV notification, check whether the root
// port already has a configured address. Never assume an address or skip
// the Mic Mini device and format checks in startRx.
static void checkAddress() {
    if(address || link!=WAIT_RX) return;
    uint8_t found=0;
    int count=0;
    if(usb_host_device_addr_list_fill(1,&found,&count)==ESP_OK &&
       count==1 && found>0 && found<128) {
        address=found;
        portState.fetch_or(BY_LIST);
    }
}

static const char *displayStatus(Link state, unsigned port, bool live, uint32_t age) {
    if(state==STREAM && !live) return "NO AUDIO";
    if(state!=WAIT_RX || age<5000) return linkText(state);
    if(!(port & HOST_UP)) return "HOST WAIT";
    if(port & ATTACHED) return "USB ENUM";
    return port & SEEN ? "USB LOST" : "NO LINK";
}

static void notice(const usb_host_client_event_msg_t *msg,void*) {
    if(msg->event==USB_HOST_CLIENT_EVENT_NEW_DEV) address=msg->new_dev.address;
    if(msg->event==USB_HOST_CLIENT_EVENT_DEV_GONE) link=UNPLUGGED;
}

static void process() {
    uint32_t flags=0;
    usb_host_lib_handle_events(0,&flags);
    usb_host_client_handle_events(client,1);
}

static bool control(const uint8_t *setup,int extra=0) {
    complete=false;
    ctrl->device_handle=device;
    ctrl->bEndpointAddress=0;
    ctrl->callback=[](usb_transfer_t*) { complete=true; };
    ctrl->num_bytes=8+extra;
    memcpy(ctrl->data_buffer,setup,8);
    if(usb_host_transfer_submit_control(client,ctrl)!=ESP_OK) return false;
    uint32_t at=millis();
    while(!complete && link!=UNPLUGGED && millis()-at<1200) process();
    return complete && link!=UNPLUGGED && ctrl->status==USB_TRANSFER_STATUS_COMPLETED;
}

static bool clock48() {
    // UAC2 CUR, Clock Source entity 1, sample frequency selector 1, control IF 0.
    const uint8_t readHz[]={0xa1,1,0,1,0,1,4,0}, setHz[]={0x21,1,0,1,0,1,4,0};
    const uint8_t hz[]={0x80,0xbb,0,0};
    if(!control(readHz,4) || ctrl->actual_num_bytes!=12) return false;
    if(!memcmp(ctrl->data_buffer+8,hz,4)) return true;
    memcpy(ctrl->data_buffer+8,hz,4);
    return control(setHz,4) && control(readHz,4) && ctrl->actual_num_bytes==12 &&
           !memcmp(ctrl->data_buffer+8,hz,4);
}

static void received(usb_transfer_t *t) {
    if(link!=STREAM) return;
    if(t->status!=USB_TRANSFER_STATUS_COMPLETED) {
        link=t->status==USB_TRANSFER_STATUS_NO_DEVICE?UNPLUGGED:PIPE_ERROR;
        return;
    }
    for(int i=0;i<t->num_isoc_packets;i++) {
        auto &p=t->isoc_packet_desc[i];
        if(p.status!=USB_TRANSFER_STATUS_COMPLETED ||
           !converter.packet(t->data_buffer+288*i,p.actual_num_bytes,partial.data+have)) {
            ++lost; ++partial.seq; have=0;
            converter=Converter{};
            continue;
        }
        ++frames;
        have+=16;
        if(have==400) {
            ++partial.seq;
            if(xQueueSend(blocks,&partial,0)!=pdTRUE) ++lost;
            lastGood=millis();
            have=0;
        }
    }
    if(usb_host_transfer_submit(t)!=ESP_OK) link=PIPE_ERROR;
}

static Link startRx() {
    const usb_device_desc_t *desc=nullptr;
    const usb_config_desc_t *cfg=nullptr;
    link=DESCRIPTOR;
    if(usb_host_device_open(client,address,&device)!=ESP_OK ||
       usb_host_get_device_descriptor(device,&desc)!=ESP_OK ||
       desc->idVendor!=0x2ca3 || desc->idProduct!=0x4015) return WRONG_RX;
    if(usb_host_get_active_config_descriptor(device,&cfg)!=ESP_OK ||
       !supported(reinterpret_cast<const uint8_t*>(cfg),cfg->wTotalLength)) return BAD_FORMAT;
    if(usb_host_interface_claim(client,device,0,0)!=ESP_OK ||
       usb_host_interface_claim(client,device,1,1)!=ESP_OK) return ALT_ERROR;
    if(usb_host_transfer_alloc(72,0,&ctrl)!=ESP_OK) return NO_RAM;
    link=CLOCK;
    if(!clock48()) return BAD_RATE;
    // IDF 4.4 claim allocates the pipes but does not issue SET_INTERFACE.
    link=SET_ALT;
    const uint8_t alternate[]={1,11,1,0,1,0,0,0};
    if(!control(alternate)) return ALT_ERROR;
    constexpr int packets=8;
    for(int j=0;j<4;j++) {
        usb_transfer_t *t=nullptr;
        if(usb_host_transfer_alloc(288*packets,packets,&t)!=ESP_OK) return NO_RAM;
        t->device_handle=device;
        t->bEndpointAddress=0x83;
        t->callback=received;
        t->num_bytes=288*packets;
        for(int i=0;i<packets;i++) t->isoc_packet_desc[i].num_bytes=288;
        if(usb_host_transfer_submit(t)!=ESP_OK) return PIPE_ERROR;
    }
    return STREAM;
}

static void host(void*) {
    usb_host_config_t cfg{};
    cfg.intr_flags=ESP_INTR_FLAG_LEVEL1;
    usb_host_client_config_t c{};
    c.max_num_event_msg=5;
    c.async.client_event_callback=notice;
    if(usb_host_install(&cfg)!=ESP_OK || usb_host_client_register(&c,&client)!=ESP_OK) {
        link=NO_HOST;
        vTaskDelete(nullptr);
        return;
    }
    uint32_t checked=millis();
    while(!address) {
        samplePort(mini_port_sample());
        process();
        if(millis()-checked>=500) {
            checked=millis();
            checkAddress();
        }
    }
    samplePort(mini_port_sample());
    Link next=startRx();
    if(link!=UNPLUGGED) link=next;
    // Never attach a replacement microphone mid-session. Del or D returns
    // USB ownership to the serial device by a normal software restart.
    for(;;) process();
}
}
