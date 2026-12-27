#pragma once
#include <esp_wifi.h>
#include <ping/ping_sock.h>
#include "motion.h"

namespace sensing {
enum State { OFF, JOIN, CAL, READY, ERROR_STOP };
static State phase;
static Motion detector;
static QueueHandle_t queue;
static esp_ping_handle_t ping;
static uint8_t ap[6];
static uint32_t since, window, good;
static unsigned tones;
static char label[42];
static bool active() { return phase==JOIN || phase==CAL || phase==READY; }

static void capture(void*,wifi_csi_info_t *info) {
    // Driver task: no heap, logging, packet payloads or display operations.
    if(!info || !info->buf || info->len<128 || memcmp(info->mac,ap,6)) return;
    xQueueSend(queue,info->buf,0);
}
static void show(const char *s) {
    snprintf(label,sizeof label,"M %s",s);
    panel::dirty=true;
}
static void stop(const char *why=nullptr) {
    if(active()) {
        esp_wifi_set_csi(false);
        esp_wifi_set_csi_rx_cb(nullptr,nullptr);
        if(ping) {
            esp_ping_stop(ping);
            esp_ping_delete_session(ping);
            ping=nullptr;
        }
        WiFi.disconnect(true,false);
        inbox::busy=false;
    }
    phase=why?ERROR_STOP:OFF;
    if(why) show(why);
    else { label[0]=0; panel::dirty=true; }
}
static void begin() {
    if(active() || panel::mode!=panel::HOME || !healthy || inbox::busy ||
       resident::isolating || panel::local.test || !inbox::enabled || !inbox::prefs.current.ssid[0]) {
        if(!active()) show("BUSY / WIFI");
        return;
    }
    if(!queue) queue=xQueueCreate(16,128);
    if(!queue) { stop("RAM"); return; }
    detector=Motion{}; tones=0;
    phase=JOIN; inbox::busy=true;
    show("Wi-Fi...");
    WiFi.persistent(false);
    if(!WiFi.mode(WIFI_STA)) { stop("RADIO"); return; }
    WiFi.begin(inbox::prefs.current.ssid,inbox::prefs.current.pass);
    since=millis();
}
static void listen() {
    if(!WiFi.BSSID() || !uint32_t(WiFi.gatewayIP())) { stop("AP"); return; }
    memcpy(ap,WiFi.BSSID(),6);
    xQueueReset(queue);
    WiFi.setSleep(false);
    wifi_csi_config_t cfg={true,false,false,false,true,false,0};
    if(esp_wifi_set_csi_config(&cfg)!=ESP_OK || esp_wifi_set_csi_rx_cb(capture,nullptr)!=ESP_OK ||
       esp_wifi_set_csi(true)!=ESP_OK) { stop("CSI SETUP"); return; }
    esp_ping_config_t pc=ESP_PING_DEFAULT_CONFIG();
    pc.count=ESP_PING_COUNT_INFINITE;
    pc.interval_ms=50; pc.timeout_ms=45;
    IP_ADDR4(&pc.target_addr,WiFi.gatewayIP()[0],WiFi.gatewayIP()[1],WiFi.gatewayIP()[2],WiFi.gatewayIP()[3]);
    esp_ping_callbacks_t cb{};
    if(esp_ping_new_session(&pc,&cb,&ping)!=ESP_OK || esp_ping_start(ping)!=ESP_OK) {
        stop("PING"); return;
    }
    phase=CAL; since=window=good=millis(); show("CAL stay still");
}
static void report() {
    Serial.printf("CSI %u %u %u %u %u %u %u %s\n",unsigned(phase),detector.frames,
        detector.samples,detector.score,detector.threshold,detector.hits,tones,label);
}
static bool receive(const char *line) {
    if(strncmp(line,"CSI ",4)) return false;
    if(!strcmp(line,"CSI START")) begin();
    else if(!strcmp(line,"CSI STOP")) stop();
    else if(strcmp(line,"CSI STATE")) { Serial.println("CSI REJECT"); return true; }
    report(); return true;
}
static void tick() {
    static bool held;
    bool m=M5Cardputer.Keyboard.isKeyPressed('m');
    if(m && !held && panel::mode==panel::HOME) {
        if(active()) stop(); else begin();
    }
    held=m;
    if(!active()) { if(direct::active) label[0]=0; return; }
    if((panel::mode!=panel::HOME && panel::mode!=panel::HAND) || !healthy) { stop(); return; }
    uint32_t now=millis();
    if(phase==JOIN) {
        if(WiFi.status()==WL_CONNECTED) listen();
        else if(now-since>25000) stop("NO WIFI");
        return;
    }
    if(WiFi.status()!=WL_CONNECTED || !WiFi.BSSID() || memcmp(ap,WiFi.BSSID(),6)) { stop("LINK LOST"); return; }
    int8_t buf[128];
    for(int i=0;i<16 && xQueueReceive(queue,buf,0);i++) {
        Profile p;
        if(p.decode(buf,sizeof buf)) detector.add(p);
    }
    if(now-window<250) return;
    window=now;
    if(detector.count>=2) good=now;
    if(now-good>4000 || (phase==CAL && now-since>20000)) { stop("NO CSI"); return; }
    if(detector.finish(now) && !waveEnabled()) {
        if(!panel::localTone && !panel::hold.down && panel::speaker.begin()) {
            panel::speaker.setVolume(84);
            panel::localTone=true;
            if(panel::speaker.tone(880,140)) ++tones;
        }
        report();
        if(phase==READY && panel::mode==panel::HOME && !panel::hold.down &&
           !M5Cardputer.Keyboard.isPressed()) {
            lesson::motion();
            if(!active()) return;
        }
    }
    if(detector.threshold) phase=READY;
    if(phase==CAL) snprintf(label,sizeof label,"M CAL %u/32",detector.samples);
    else snprintf(label,sizeof label,"M %s  #%u",now-good>500?"WAIT":detector.hits && now-detector.last<1800?"MOTION":"READY",detector.hits);
    panel::dirty=true;
}
}
static const char *motionLabel() { return sensing::label; }
