#pragma once
#include <stdint.h>
#include <math.h>
#include <stdlib.h>

// 12 groups of four occupied LLTF bins. Exclude DC, guards and the first word.
struct Profile {
    unsigned v[12]{};
    bool decode(const int8_t *p, unsigned bytes) {
        if(!p || bytes<128) return false;
        unsigned total=0;
        for(unsigned i=0;i<12;i++) {
            unsigned start=(i<6?3:38)+4*(i%6);
            float a=0;
            for(unsigned k=start;k<start+4;k++) {
                int x=p[k*2], y=p[k*2+1];
                a+=sqrtf(float(x*x+y*y));
            }
            v[i]=unsigned(a*16);
            total+=v[i];
        }
        if(total<768) return false;
        for(auto &x:v) x=x*12000/total; // remove common receiver gain
        return true;
    }
};
struct Motion {
    Profile prev{},sum{};
    unsigned count=0, frames=0, score=0, threshold=0, hits=0, samples=0;
    unsigned quiet[32]{},high=0,low=0;
    bool prior=false, triggered=false;
    uint32_t last=0;
    void add(const Profile &p) {
        if(count>=32) return;
        for(int i=0;i<12;i++) sum.v[i]+=p.v[i];
        ++count; ++frames;
    }
    bool finish(uint32_t now) {
        unsigned n=count;
        count=0;
        Profile p=sum;
        sum=Profile{};
        if(n<2) { prior=false; high=low=0; score=0; return false; }
        unsigned diff=0;
        for(int i=0;i<12;i++) {
            p.v[i]/=n;
            diff+=abs(int(prev.v[i])-int(p.v[i]));
        }
        prev=p;
        if(!prior) { prior=true; return false; }
        score=diff/12;
        if(samples<32) {
            unsigned i=samples++;
            while(i && quiet[i-1]>score) { quiet[i]=quiet[i-1]; --i; }
            quiet[i]=score;
            if(samples==32) threshold=quiet[26]+(quiet[26]-quiet[8])*2+10;
            return false;
        }
        if(score>threshold) {
            low=0;
            // A single anomalous window creates two edges. Require a third.
            if(++high>=3 && !triggered && (!hits || now-last>=3000)) {
                triggered=true; last=now; ++hits; return true;
            }
        } else {
            high=0;
            if(++low>=4) triggered=false;
        }
        return false;
    }
};
