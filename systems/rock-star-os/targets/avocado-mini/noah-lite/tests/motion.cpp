#include "../src/motion.h"
#include <assert.h>
#include <stdio.h>

static Profile frame(int gain, bool move=false) {
    int8_t data[128]{};
    for(int i=0;i<64;i++) data[2*i]=gain*(move && i<30 ? 2:1);
    Profile p;
    assert(p.decode(data,sizeof data));
    return p;
}
int main(){
    Profile bad;
    int8_t empty[128]{};
    assert(!bad.decode(nullptr,128) && !bad.decode(empty,127) && !bad.decode(empty,128));
    Motion m;
    uint32_t now=0;
    auto step=[&](bool moving,int packets=5){
        for(int i=0;i<packets;i++) m.add(frame(i+12,moving));
        return m.finish(now+=250);
    };
    for(int i=0;i<33;i++) assert(!step(false));
    assert(m.threshold==10 && !m.hits);
    for(int i=0;i<20;i++) assert(!step(false));
    assert(!step(true) && !step(true));  // stable new channel
    assert(!step(false,0) && !step(false));
    assert(!step(true));
    assert(!step(false));  // reject a one-window spike
    assert(!step(false));
    assert(!step(true) && !step(false) && step(true));
    assert(m.hits==1);
    for(int i=0;i<20;i++) assert(!step(i%2));
    for(int i=0;i<8;i++) assert(!step(false));
    assert(!step(true) && !step(false) && step(true));
    assert(m.hits==2);
    puts("motion calibration, gain, loss, onset, refractory interval and rearm OK");
}
