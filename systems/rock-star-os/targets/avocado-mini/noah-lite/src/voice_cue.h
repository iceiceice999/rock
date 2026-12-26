#pragma once
#include "word.h"
#include <string.h>

// A short user-taught sound. Only quantized spectral shape and relative loudness
// survive. A match is neither a transcript nor evidence of identity or consent.
namespace voicecue {
struct Cue {
    static constexpr int slots=32;
    struct Feature {
        int8_t shape[Word::bands];
        uint8_t level;
    };
    uint8_t length; // Number of original 25 ms frames, before compression.
    Feature frames[slots];
    uint8_t check;

    bool encode(const Word &sample) {
        memset(this,0,sizeof *this);
        if(!usable(sample)) return false;
        length=uint8_t(sample.length);
        const int count=length<slots?length:slots;
        // Each interval covers one or two frames. The same partition is used
        // below when comparing at the original time resolution.
        for(int i=0;i<count;i++) {
            const int first=(i*length+count-1)/count;
            const int end=((i+1)*length+count-1)/count;
            const auto &a=sample.frames[sample.start+first];
            const auto &b=sample.frames[sample.start+end-1];
            float norm=0;
            for(int k=0;k<Word::bands;k++) {
                const float v=a.x[k]+b.x[k];
                norm+=v*v;
            }
            const float scale=norm>0.001f?127.f/sqrtf(norm):0.f;
            for(int k=0;k<Word::bands;k++)
                frames[i].shape[k]=int8_t(lroundf((a.x[k]+b.x[k])*scale));
            frames[i].level=uint8_t(lroundf(255.f*fminf(1.f,(a.level+b.level)*.5f/sample.peak)));
        }
        check=checksum();
        if(valid()) return true;
        memset(this,0,sizeof *this);
        return false;
    }

    bool valid() const {
        if(length<9 || length>64 || check!=checksum()) return false;
        int voiced=0;
        for(int i=0;i<slots;i++) {
            const auto &frame=frames[i];
            int norm=0;
            for(auto v:frame.shape) {
                if(v==-128) return false;
                norm+=int(v)*int(v);
            }
            if(i>=length && (norm || frame.level)) return false;
            // Rounding 16 components can move a unit vector by at most 2/127.
            if(norm && (norm<125*125 || norm>129*129)) return false;
            if(norm && frame.level>=28) ++voiced;
        }
        return voiced>=4;
    }

    int distance(const Word &sample) const {
        if(!valid() || !usable(sample)) return 999;
        const int n=sample.length,m=length;
        if(n*2<m || m*2<n) return 999;
        const int count=m<slots?m:slots;
        // Mirror Word::distance without expanding the template into another Word.
        float row[65]={};
        for(int j=1;j<=m;j++) row[j]=1000;
        for(int i=1;i<=n;i++) {
            float diag=row[0];
            row[0]=1000;
            const auto &a=sample.frames[sample.start+i-1];
            const float level=fminf(1.f,a.level/sample.peak);
            for(int j=1;j<=m;j++) {
                const float up=row[j];
                if(fabsf(float(i)/float(n)-float(j)/float(m))>.28f) row[j]=1000;
                else {
                    const auto &b=frames[(j-1)*count/m];
                    float dot=0;
                    for(int k=0;k<Word::bands;k++) dot+=a.x[k]*b.shape[k];
                    const float cost=1.f-fminf(1.f,dot/127.f)+.35f*fabsf(level-b.level/255.f);
                    row[j]=cost+fminf(diag,.08f+fminf(up,row[j-1]));
                }
                diag=up;
            }
        }
        return int(row[m]*2000.f/float(n+m)+.5f);
    }

private:
    static bool usable(const Word &w) {
        if(w.count<32 || w.count>Word::capacity || w.length<9 || w.length>64 ||
           w.start<4 || w.start>w.count-w.length || !isfinite(w.peak) || w.peak<25 ||
           w.peak>32769 || !isfinite(w.floorLevel) || w.floorLevel<0 ||
           w.peak<w.floorLevel*3.2f) return false;
        const float gate=fmaxf(w.peak*.11f,w.floorLevel*2.1f);
        int active=0;
        for(int i=0;i<w.length;i++) {
            const auto &v=w.frames[w.start+i];
            if(!isfinite(v.level) || v.level<0 || v.level>32769) return false;
            float norm=0;
            for(float x:v.x) {
                if(!isfinite(x) || fabsf(x)>1.001f) return false;
                norm+=x*x;
            }
            if(norm>1.001f) return false;
            const bool adjacent=v.level>gate &&
                ((i && w.frames[w.start+i-1].level>gate) ||
                 (i+1<w.length && w.frames[w.start+i+1].level>gate));
            if(adjacent) {
                if(norm<0.001f) return false;
                ++active;
            } else if(!i || i==w.length-1) return false;
        }
        return active>=7 && active*2>=w.length;
    }

    // CRC-8 over length and all slots, including the zeroed unused tail.
    uint8_t checksum() const {
        const auto *p=reinterpret_cast<const uint8_t*>(this);
        uint8_t crc=0;
        for(unsigned i=0;i<sizeof *this-1;i++) {
            crc^=p[i];
            for(int bit=0;bit<8;bit++) crc=uint8_t((crc<<1)^((crc&128)?7:0));
        }
        return crc;
    }
};
static_assert(sizeof(Cue)==546,"Unexpected acoustic cue layout");
}
