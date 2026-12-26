#pragma once
#include <stddef.h>
#include <stdint.h>

// Continuous mono IMA ADPCM. Reset once per utterance, never between microphone
// buffers. No block headers. The first sample occupies the low nibble.
namespace voicecodec {
namespace detail {
static constexpr int16_t steps[89]={
    7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,
    34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,
    157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,
    724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,
    3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,
    15289,16818,18500,20350,22385,24623,27086,29794,32767
};
static constexpr int8_t changes[8]={-1,-1,-1,-1,2,4,6,8};
}

struct Encoder {
    void reset() { predictor=0; index=0; }

    // n must be even. Caller supplies n/2 bytes of output. A partial pair
    // invalidates the entire input chunk and leaves the stream unchanged.
    void push(const int16_t *pcm,size_t n,uint8_t *out) {
        if((n&1) || !pcm || !out) return;
        for(size_t i=0;i<n;i+=2) {
            const uint8_t first=encode(pcm[i]);
            out[i/2]=uint8_t(first | (encode(pcm[i+1])<<4));
        }
    }

private:
    int32_t predictor=0;
    int index=0;

    uint8_t encode(int16_t sample) {
        int32_t delta=int32_t(sample)-predictor;
        const bool negative=delta<0;
        if(negative) delta=-delta;
        int32_t step=detail::steps[index];
        int32_t increment=step>>3;
        unsigned magnitude=0;
        for(unsigned bit=4;bit;bit>>=1,step>>=1) {
            if(delta>=step) {
                delta-=step;
                increment+=step;
                magnitude|=bit;
            }
        }
        predictor+=negative ? -increment : increment;
        if(predictor>32767) predictor=32767;
        if(predictor<-32768) predictor=-32768;
        index+=detail::changes[magnitude];
        if(index>88) index=88;
        if(index<0) index=0;
        return uint8_t(magnitude | (negative?8:0));
    }
};
}
