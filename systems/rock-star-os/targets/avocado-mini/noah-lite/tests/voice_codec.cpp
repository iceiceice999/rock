// Synthetic samples only. No recording, files, network or device needed.
#include "../src/voice_codec.h"
#include <algorithm>
#include <cassert>
#include <cstring>
#include <vector>

using voicecodec::Encoder;

// Decode the low nibble first, using an independent predictor and index.
static std::vector<int16_t> decode(const uint8_t *data,size_t bytes) {
    std::vector<int16_t> pcm;
    int predictor=0,index=0;
    for(size_t i=0;i<bytes*2;i++) {
        const int code=(data[i/2]>>((i%2)*4))&15;
        const int step=voicecodec::detail::steps[index];
        int change=step/8;
        if(code&1) change+=step/4;
        if(code&2) change+=step/2;
        if(code&4) change+=step;
        predictor=std::clamp(predictor+((code&8)?-change:change),-32768,32767);
        index=std::clamp(index+((code&4)?2*(1+(code&3)):-1),0,88);
        pcm.push_back(int16_t(predictor));
    }
    return pcm;
}

int main() {
    // Reference bytes from Python audioop.lin2adpcm with initial state (0, 0),
    // swapping each pair of nibbles. Reconstructed PCM from audioop.adpcm2lin.
    const int16_t input[]={0,1,2,3,4,5,6,7,8,9,10,11,100,200,300,400,500,1000,2000,3000,32767,-32768,0,-1};
    const uint8_t bytes[]={0x10,0x11,0x11,0x11,0x11,0x11,0x77,0x77,0x76,0x36,0xf7,0x88};
    const std::vector<int16_t> restored={0,1,2,3,4,5,6,7,8,9,10,11,22,52,115,251,505,1026,1997,2924,4728,855,302,-201};
    Encoder encoder;
    uint8_t out[sizeof bytes]{};
    encoder.push(input,3,out); // Reject an incomplete group without altering the state.
    encoder.push(input,0,out);
    for(auto x:out) assert(x==0);
    encoder.push(input,2,out);
    encoder.push(input+2,22,out+1);
    assert(!memcmp(out,bytes,sizeof bytes));
    assert(decode(out,sizeof out)==restored);

    std::vector<int16_t> extremes(16,32767);
    extremes.insert(extremes.end(),8,-32768);
    extremes.insert(extremes.end(),{32767,-32768,32767,-32768,32767,-32768,32767,-32768,1,-1,0,0});
    const uint8_t clipped[]={0x77,0x77,0x77,0x77,0x77,0x02,0x00,0x00,0xff,0x89,0x80,0x08,0xc7,0xf7,0xf7,0xf7,0x03,0x80};
    uint8_t packed[sizeof clipped]{};
    encoder.reset();
    encoder.push(extremes.data(),extremes.size(),packed);
    assert(!memcmp(packed,clipped,sizeof clipped));
    const auto samples=decode(packed,sizeof packed);
    assert(samples[10]==32767 && samples[19]==-32768 && samples.back()==301);

    // Eight seconds at 16 kHz, changing triangular wave with gaps.
    constexpr size_t count=8*16000;
    std::vector<int16_t> pcm(count);
    int phase=0;
    for(size_t i=0;i<count;i++) {
        phase=(phase+170+int((i/250)%320))%16000;
        pcm[i]=i%4000<160?0:int16_t((phase<8000?phase-4000:12000-phase)*3);
    }
    std::vector<uint8_t> whole(count/2),split(count/2+2,0xa5);
    encoder.reset();
    encoder.push(pcm.data(),count,whole.data());
    encoder.reset();
    for(size_t pos=0;pos<count;pos+=800)
        encoder.push(pcm.data()+pos,800,split.data()+1+pos/2);
    assert(whole.size()==64000 && split.front()==0xa5 && split.back()==0xa5);
    assert(!memcmp(whole.data(),split.data()+1,whole.size()));
    uint32_t check=2166136261u;
    for(auto b:whole) check=(check^b)*16777619u;
    assert(check==0x6a38b693u); // Reference bytes from the same audioop conversion.
    const auto decoded=decode(whole.data(),whole.size());
    assert(decoded.size()==pcm.size());
    int64_t error=0;
    for(size_t i=0;i<count;i++) {
        const int64_t delta=int64_t(pcm[i])-decoded[i];
        error+=delta*delta;
    }
    assert(error<100000*int64_t(count));
    std::fill(pcm.begin(),pcm.end(),0);
    encoder.reset();
    encoder.push(pcm.data(),count,whole.data());
    for(auto b:whole) assert(b==0);
}
