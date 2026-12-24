#pragma once
#include <math.h>
#include <stdint.h>

// Speaker-dependent isolated word matching. 25 ms at 16 kHz. Only normalized
// spectra survive the recording. This is not an identity or approval signal.
struct Word {
    static constexpr int bands=16, capacity=128;
    struct Vector { float x[bands]; float level; };
    Vector frames[capacity];
    int count=0, start=0, length=0;
    float peak=0, floorLevel=0;

    void push(const int16_t *p) {
        if(count>=capacity) return;
        auto &v=frames[count++];
        float mean=0,power=0;
        for(int i=0;i<400;i++) mean+=p[i];
        mean/=400;
        for(int i=0;i<400;i++) { float x=p[i]-mean; power+=x*x; }
        v.level=sqrtf(power/400);
        float avg=0;
        for(int k=0;k<bands;k++) {
            float energy=1;
            for(int j=0;j<4;j++) {
                float hz=135*powf(1.061f,k*4+j);
                float a=2*cosf(hz*6.2831853f/16000), u=0,w=0;
                for(int i=0;i<400;i++) {
                    float x=(p[i]-mean)+a*u-w; w=u; u=x;
                }
                energy+=u*u+w*w-a*u*w;
            }
            v.x[k]=logf(energy>1?energy:1);
            avg+=v.x[k];
        }
        avg/=bands;
        float norm=0.001f;
        for(float &x:v.x) { x-=avg; norm+=x*x; }
        norm=sqrtf(norm);
        for(float &x:v.x) x/=norm;
    }
    bool trim() {
        if(count<32) return false;
        float sorted[capacity];
        peak=0;
        for(int i=0;i<count;i++) {
            float x=frames[i].level;
            if(i<4) x=0;
            if(x>peak) peak=x;
            int j=i;
            while(j && sorted[j-1]>x) {sorted[j]=sorted[j-1];--j;}
            sorted[j]=x;
        }
        floorLevel=sorted[count/4];
        // Ignore isolated clicks when setting gain. Require adjacent voiced frames.
        peak=sorted[count-4];
        if(peak<25 || peak<floorLevel*3.2f) return false;
        float gate=fmaxf(peak*.11f,floorLevel*2.1f);
        int first=count,last=-1,active=0;
        for(int i=4;i<count;i++) if(frames[i].level>gate &&
            ((i>4 && frames[i-1].level>gate) || (i+1<count && frames[i+1].level>gate))) {
            if(i<first) first=i;
            last=i; ++active;
        }
        start=first; length=last-first+1;
        return active>=7 && length>=9 && length<=64 && active*2>=length;
    }
    // Banded dynamic time warping on spectral shape and amplitude envelope.
    int distance(const Word &other) const {
        int n=length,m=other.length;
        if(n<9 || m<9 || n*2<m || m*2<n || n>64 || m>64) return 999;
        float row[65]={};
        for(int j=1;j<=m;j++) row[j]=1000;
        for(int i=1;i<=n;i++) {
            float diag=row[0]; row[0]=1000;
            const auto &a=frames[start+i-1];
            for(int j=1;j<=m;j++) {
                const auto &b=other.frames[other.start+j-1];
                float dot=0;
                for(int k=0;k<bands;k++) dot+=a.x[k]*b.x[k];
                float cost=1-dot+.35f*fabsf(fminf(1,a.level/peak)-fminf(1,b.level/other.peak));
                float up=row[j];
                row[j]=fabsf(float(i)/n-float(j)/m)>.28f?1000:
                    cost+fminf(diag,.08f+fminf(up,row[j-1]));
                diag=up;
            }
        }
        return int(row[m]*2000/(n+m)+.5f);
    }
};

struct Wave {
    unsigned bits=0, calm=0;
    bool armed=false;
    void clear() { bits=calm=0; armed=false; }
    bool step(unsigned score,unsigned threshold,bool valid) {
        if(!valid || !threshold) { clear(); return false; }
        // Look for repeated channel changes within 1.25 s after a quiet interval.
        unsigned limit=threshold*3/4;
        if(limit<24) limit=24;
        if(score<=limit) { if(++calm>=4) armed=true; } else calm=0;
        bits=((bits<<1)|(score>limit))&31;
        if(armed && __builtin_popcount(bits)>=3) { clear(); return true; }
        return false;
    }
};
