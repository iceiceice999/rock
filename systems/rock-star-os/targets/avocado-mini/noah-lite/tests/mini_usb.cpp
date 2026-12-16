#include <cstdio>
#include <cassert>
#include <cstdint>
#include <cstring>
#include <atomic>
#include <vector>
#include <queue>
#include <memory>
#include <algorithm>
#include "usb/usb_host.h"
#include "mini_usb.h"
#include <array>
static unsigned phase=0;
static int alt=0, nReads=0;
static uint32_t hz=44100;
static std::vector<usb_transfer_t *> audio;
static std::queue<mini::Block> done;
static std::vector<std::unique_ptr<usb_transfer_t>> allocations;
static uint8_t desc[]={9,2,73,0,2,1,0,128,50,9,4,0,0,0,1,1,32,0,8,36,10,1,7,7,0,0,9,4,1,0,0,1,2,32,0,9,4,1,1,1,1,2,32,0,16,36,1,5,0,1,1,0,0,0,2,3,0,0,0,0,6,36,2,1,3,24,7,5,0x83,13,32,1,1};
int usb_host_get_active_config_descriptor(int,const usb_config_desc_t **p){
 *p=reinterpret_cast<const usb_config_desc_t*>(desc);return 0;
}
int usb_host_transfer_alloc(int,int n,usb_transfer_t **p){
 allocations.emplace_back(new usb_transfer_t{});
 (*p)=allocations.back().get();(*p)->num_isoc_packets=n;
 return 0;
}
int usb_host_transfer_submit_control(int,usb_transfer_t *t) {
 auto s=t->data_buffer;
 if(s[0]==0xa1){
   assert(s[1]==1 && s[3]==1 && s[5]==1 && s[6]==4);
   memcpy(s+8,&hz,4); nReads++;
 }else if(s[0]==0x21){
   memcpy(&hz,s+8,4); assert(hz==48000);
 }else{
   assert(s[0]==1 && s[1]==11 && s[2]==1 && s[4]==1 && hz==48000);
   ++alt;
 }
 t->status=0; t->actual_num_bytes=t->num_bytes; t->callback(t);return 0;
}
int usb_host_transfer_submit(usb_transfer_t *t){
 assert(alt==1 && t->num_bytes==2304 && t->num_isoc_packets==8 && t->bEndpointAddress==0x83);
 for(int j=0;j<8;j++)assert(t->isoc_packet_desc[j].num_bytes==288);
 if(!phase)audio.push_back(t);
 return 0;
}
int xQueueSend(int,const void *s,int){
 done.push(*static_cast<const mini::Block*>(s));return 1;
}
int main(){
 using namespace mini;
 assert(startRx()==STREAM);
 assert(nReads==2 && alt==1 && audio.size()==4);
 mini::link=STREAM;
 phase=1;
 for(int n=0;n<125;n++){
  auto t=audio[n%4];
  for(int i=0;i<8;i++){ t->isoc_packet_desc[i].actual_num_bytes=288;t->isoc_packet_desc[i].status=0; }
  t->callback(t);
 }
 assert(frames==1000 && lost==0 && done.size()==40);
 while(!done.empty()) done.pop();
 auto t=audio[0];t->isoc_packet_desc[0].actual_num_bytes=282; t->callback(t);
 assert(lost==1 && have==7*16);
 usb_host_client_event_msg_t m{};m.event=USB_HOST_CLIENT_EVENT_DEV_GONE;notice(&m,nullptr);
 t->callback(t);
 assert(mini::link==UNPLUGGED && frames==1007 && done.empty());
 puts("Simulated UAC2: rate 44100 -> 48000, alt 1, 1000 packets -> 40 blocks; gap and unplug OK");
}
