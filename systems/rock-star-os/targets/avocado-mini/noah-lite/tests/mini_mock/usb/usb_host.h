#pragma once
#include <stdint.h>
typedef int QueueHandle_t;
typedef int usb_host_client_handle_t;
typedef int usb_device_handle_t;
struct usb_host_client_event_msg_t {int event; struct {int address;} new_dev;};
struct usb_transfer_t {int num_bytes, num_isoc_packets,bEndpointAddress,actual_num_bytes,device_handle,status;
 uint8_t data_buffer[2304];
 struct {int num_bytes,actual_num_bytes,status;} isoc_packet_desc[8];
 void(*callback)(usb_transfer_t*);
};
struct usb_device_desc_t{int idVendor,idProduct;};
struct usb_config_desc_t{uint8_t len,t;uint16_t wTotalLength;};
struct usb_host_config_t{int intr_flags;};
struct usb_host_client_config_t {int max_num_event_msg; struct {void(*client_event_callback)(const usb_host_client_event_msg_t*,void*);} async;};
enum {USB_TRANSFER_STATUS_COMPLETED=0,USB_TRANSFER_STATUS_NO_DEVICE=1,USB_HOST_CLIENT_EVENT_NEW_DEV=3,USB_HOST_CLIENT_EVENT_DEV_GONE=4,ESP_OK=0,ESP_INTR_FLAG_LEVEL1=1,pdTRUE=1};
inline uint32_t millis(){return 120;}
inline void usb_host_lib_handle_events(int,uint32_t*){}
inline void usb_host_client_handle_events(int,int){}
inline int usb_host_install(usb_host_config_t*){return 0;}
inline int usb_host_client_register(usb_host_client_config_t*,int*){return 0;}
inline void vTaskDelete(void*){}
inline int usb_host_device_open(int,int,int*){return 0;}
inline int usb_host_get_device_descriptor(int,const usb_device_desc_t**p){static usb_device_desc_t d{0x2ca3,0x4015};*p=&d;return 0;}
inline int usb_host_interface_claim(int,int,int,int){return 0;}
int usb_host_get_active_config_descriptor(int,const usb_config_desc_t**);
int usb_host_transfer_alloc(int,int,usb_transfer_t**);
int usb_host_transfer_submit_control(int,usb_transfer_t*);
int usb_host_transfer_submit(usb_transfer_t*);
int xQueueSend(int,const void*,int);
int usb_host_device_addr_list_fill(int,uint8_t*,int*);
