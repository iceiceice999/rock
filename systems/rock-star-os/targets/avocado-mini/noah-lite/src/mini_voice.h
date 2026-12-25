#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include "word.h"

namespace mini {
// Only the measured DJI Mic Mini UAC2 full-speed profile. No HID/vendor interfaces.
inline bool supported(const uint8_t *p, size_t n) {
    bool stream=false, pcm=false, bits=false, input=false, control=false, clock=false;
    while (n>=2) {
        unsigned len=p[0];
        if (len<2 || len>n) return false;
        if (p[1]==4) {
            if (len<9) return false;
            if (stream && pcm && bits && input) return clock;
            control=p[2]==0 && p[3]==0 && p[5]==1 && p[6]==1 && p[7]==0x20;
            stream=p[2]==1 && p[3]==1 && p[4]==1 && p[5]==1 && p[6]==2 && p[7]==0x20;
            pcm=bits=input=false;
        } else if (control && p[1]==0x24 && len>=8 && p[2]==10 && p[3]==1) {
            clock=true;
        } else if (stream && p[1]==0x24 && len>=3) {
            if (p[2]==1) pcm=len>=16 && p[5]==1 && p[6]==1 && !p[7] && !p[8] && !p[9] && p[10]==2;
            if (p[2]==2) bits=len>=6 && p[3]==1 && p[4]==3 && p[5]==24;
        } else if (stream && p[1]==5) {
            input=len>=7 && p[2]==0x83 && p[3]==0x0d && p[4]==32 && p[5]==1 && p[6]==1;
        }
        p+=len; n-=len;
    }
    return !n && clock && stream && pcm && bits && input;
}

// Each USB frame is one millisecond. Keep the stronger of two channels
// with hysteresis (a single transmitter can be on either side).
struct Converter {
    struct Filter {
        int32_t prev[4]{};
        int32_t apply(const uint8_t *p) {
            int32_t x=int16_t(uint16_t(p[1]) | uint16_t(p[2])<<8);
            int32_t y=x+4*prev[0]+6*prev[1]+4*prev[2]+prev[3];
            prev[3]=prev[2]; prev[2]=prev[1]; prev[1]=prev[0]; prev[0]=x;
            return y;
        }
    } f[2];
    unsigned side=0;
    uint32_t strength[2]{};
    bool packet(const uint8_t *p, size_t n, int16_t *out) {
        if (n!=288) return false;
        int16_t temp[2][16];
        for (int ch=0; ch<2; ++ch) {
            uint32_t total=0;
            for (int i=0;i<16;i++) {
                int32_t y=0;
                for (int k=0;k<3;k++) y+=f[ch].apply(p+18*i+6*k+3*ch);
                temp[ch][i]=int16_t(y/48);
                total+=abs(int(temp[ch][i]));
            }
            strength[ch]=strength[ch]*15/16+total;
        }
        if (strength[1-side]>2*strength[side]+320) side=1-side;
        memcpy(out,temp[side],sizeof temp[0]);
        return true;
    }
};

struct Block { int16_t data[400]; uint32_t seq; };

// One utterance at a time. Initial quiet calibration, adaptive noise floor,
// then a bounded voiced segment and a trailing gap. Never store PCM on flash.
struct Segment {
    Word word{};
    float noise=10;
    unsigned warm=0, quiet=0, hot=0, level=0;
    bool open=false;
    void clear() {
        word.count=0;
        quiet=hot=0; open=false;
    }
    bool feed(const int16_t *pcm) {
        double sum=0, sq=0;
        for(int i=0;i<400;i++) { sum+=pcm[i]; sq+=float(pcm[i])*pcm[i]; }
        float rms=sqrtf(fmaxf(0,float(sq/400-sum*sum/160000)));
        level=unsigned(rms);
        if(warm<16) {
            noise=(warm*noise+fminf(rms,400.f))/(warm+1);
            ++warm; return false;
        }
        bool voice=rms>fmaxf(25,noise*(open?2.4f:4.f));
        if(!open) {
            if(!voice) {
                noise=.94f*noise+.06f*fminf(rms,noise*2+10);
                clear(); return false;
            }
            // Leave space for the leading silence expected by Word::trim.
            if(!hot) { memset(word.frames,0,16*sizeof(Word::Vector)); word.count=16; }
            word.push(pcm);
            if(++hot>=2) open=true;
            return false;
        }
        word.push(pcm);
        quiet=voice?0:quiet+1;
        if (quiet<14 && word.count<100) return false;
        while(word.count<Word::capacity) word.frames[word.count++]={};
        return true;
    }
};

enum Mode { ENROLL_WAKE, ENROLL_TIMER, READY, COMMAND };
enum Event { NONE, RETRY, NEXT, ARMED, AWAKE, TIMER, MISS, EXPIRED };
struct Voice {
    Word wake{}, timer{};
    Mode mode=ENROLL_WAKE;
    int dw=999, dt=999;
    uint32_t began=0;
    static constexpr int cutoff=180, margin=36;
    Event tick(uint32_t now) {
        if(mode==COMMAND && now-began>=6000) {mode=READY; return EXPIRED;}
        return NONE;
    }
    Event accept(Word &v,uint32_t now) {
        if(tick(now)==EXPIRED) return EXPIRED;
        if(!v.trim()) return mode==READY?NONE:RETRY;
        if(mode==ENROLL_WAKE) {
            wake=v; mode=ENROLL_TIMER;
            return NEXT;
        }
        dw=v.distance(wake);
        if(mode==ENROLL_TIMER) {
            if(dw<=cutoff+margin) return RETRY;
            timer=v; mode=READY;
            return ARMED;
        }
        dt=v.distance(timer);
        if(mode==READY) {
            if(dw>cutoff || dw+margin>=dt) return NONE;
            began=now; mode=COMMAND; return AWAKE;
        }
        mode=READY;
        return dt<=cutoff && dt+margin<dw ? TIMER : MISS;
    }
};
}
