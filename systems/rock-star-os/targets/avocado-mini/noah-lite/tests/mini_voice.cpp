// Native, synthetic USB data only. No device access.
#include "../src/mini_voice.h"
#include <cassert>
#include <cstdio>
#include <vector>
using namespace mini;

static Word example(int note, float gain=2900) {
    Segment seg{};
    int16_t pcm[400]{};
    for(int i=0;i<96;i++) {
        for(int j=0;j<400;j++) {
            float f=note*(i<36?1:1.5f);
            pcm[j]=i>=24 && i<48?int16_t(gain*sinf(j*6.283185f*f/16000)):0;
        }
        if(seg.feed(pcm)) return seg.word;
    }
    assert(false);
    return {};
}

int main() {
    // Audio control clock source and streaming interface fields from Mic Mini RX.
    uint8_t cfg[]={9,4,0,0,0,1,1,32,0, 8,36,10,1,7,7,0,0,
        9,4,1,0,0,1,2,32,0, 9,4,1,1,1,1,2,32,0,
        16,36,1,5,0,1,1,0,0,0,2,3,0,0,0,0, 6,36,2,1,3,24,
        7,5,0x83,13,32,1,1};
    assert(supported(cfg,sizeof cfg));
    for(size_t n=0;n<sizeof cfg;n++) assert(!supported(cfg,n));
    for(unsigned index : {0,11,29,32,45,55,56,59,60,61,62,63}) {
        uint8_t saved=cfg[index]; cfg[index]=0;
        assert(!supported(cfg,sizeof cfg)); cfg[index]=saved;
    }
    Converter c{};
    uint8_t raw[288]{};
    int16_t out[16];
    assert(!c.packet(raw,287,out));
    for(int i=0;i<48;i++) raw[6*i+5]=0xc0;
    assert(c.packet(raw,sizeof raw,out));
    assert(out[15]==-16384 && c.side==1);
    Segment s{};
    int16_t quiet[400]{};
    for(int i=0;i<1000;i++) assert(!s.feed(quiet));
    Word wake=example(330), command=example(1400), unknown=example(2300);
    Voice v{};
    assert(v.accept(wake,100)==NEXT);
    assert(v.accept(wake,200)==RETRY);
    assert(v.accept(command,400)==ARMED);
    assert(v.accept(command,500)==NONE);
    assert(v.accept(unknown,600)==NONE);
    assert(v.accept(wake,700)==AWAKE);
    assert(v.accept(unknown,800)==MISS);
    assert(v.accept(command,900)==NONE);
    assert(v.accept(wake,1000)==AWAKE);
    assert(v.accept(command,7000)==EXPIRED);
    assert(v.accept(command,7100)==NONE);
    Word soft=example(1400,310);
    assert(v.accept(wake,0xffffff00u)==AWAKE);
    assert(v.accept(soft,1000)==TIMER);
    assert(v.accept(command,2000)==NONE);
    puts("descriptor, PCM, silence, enrollment, wake, rejection, deadline and single action OK");
}
