// Entirely synthetic microphone frames. No human recordings or hardware needed.
#include "../src/voice_cue.h"
#include <cassert>
#include <cstdio>
#include <initializer_list>
#include <limits>
#include <type_traits>

using voicecue::Cue;
static_assert(std::is_trivial<Cue>::value && std::is_standard_layout<Cue>::value,"Cue must be POD");
static_assert(sizeof(Cue)<=560,"Cue storage limit");

static Word reference,trial;
static void make(Word &w,int duration,int frequency,float gain) {
    w.count=0;
    int16_t pcm[400];
    for(int i=0;i<Word::capacity;i++) {
        const bool active=i>=16 && i<16+duration;
        const int hz=(i-16)*2<duration ? frequency : 2*frequency;
        for(int j=0;j<400;j++) {
            const float t=float(j)*6.2831853f*float(hz)/16000.f;
            pcm[j]=active?int16_t(gain*(sinf(t)+.6f*sinf(t*1.6f))):0;
        }
        w.push(pcm);
    }
}
static void compare(int duration,int otherDuration) {
    make(reference,duration,330,1200);
    assert(reference.trim());
    Cue cue{};
    assert(cue.encode(reference) && cue.valid());
    assert(cue.distance(reference)<=20);
    make(trial,otherDuration,330,600);
    assert(trial.trim());
    const int same=cue.distance(trial),original=reference.distance(trial);
    assert(same>=0 && same<=385 && abs(same-original)<45);
    make(trial,duration,2000,1400);
    assert(trial.trim());
    const int different=cue.distance(trial);
    assert(different>385 && abs(different-reference.distance(trial))<45);
    printf("frames %d/%d same %d (original %d) different %d (original %d)\n",
           duration,otherDuration,same,original,different,reference.distance(trial));
}
static void reject(const Word &w,const Cue &good) {
    Cue old=good;
    assert(!old.encode(w) && !old.valid() && old.distance(reference)>=999);
    assert(good.distance(w)>=999);
}
int main() {
    compare(23,30);
    compare(33,40);
    compare(48,35);
    compare(64,55);
    Cue good{};
    assert(good.encode(reference));
    make(trial,9,330,1100);
    assert(trial.trim() && good.distance(trial)>=999); // Duration ratio beyond 2.
    Cue shortCue{};
    assert(shortCue.encode(trial) && shortCue.distance(trial)<=20);
    assert(shortCue.distance(reference)>=999);
    for(int n:{0,2,8,65,90}) {
        make(trial,n,330,1100);
        assert(!trial.trim());
        reject(trial,good);
    }
    Cue blank{};
    assert(!blank.valid() && blank.distance(reference)>=999);
    // Saving a new, shorter sound must not retain the previous sound's tail.
    make(trial,9,330,1100);
    assert(trial.trim());
    Cue shorter=good;
    assert(shorter.encode(trial) && !memcmp(&shorter,&shortCue,sizeof shorter));
    for(size_t i=0;i<sizeof good;i++) {
        Cue damaged=good;
        reinterpret_cast<uint8_t*>(&damaged)[i]^=1;
        assert(!damaged.valid() && damaged.distance(reference)>=999);
    }
    trial.start=std::numeric_limits<int>::max(); reject(trial,good);
    trial.start=16;
    trial.count=Word::capacity+1; reject(trial,good);
    trial.count=Word::capacity;
    trial.length=-1; reject(trial,good);
    trial.length=9;
    const float before=trial.peak;
    trial.peak=0; reject(trial,good);
    trial.peak=std::numeric_limits<float>::infinity(); reject(trial,good);
    trial.peak=before;
    trial.frames[16].level=-1; reject(trial,good);
    trial.frames[16].level=before;
    trial.frames[16].x[4]=std::numeric_limits<float>::quiet_NaN(); reject(trial,good);
    trial.frames[16].x[4]=5.f; reject(trial,good);
    make(trial,64,330,1200);
    assert(trial.trim());
    // Stale trim metadata must not turn a silent envelope into a match.
    for(int i=0;i<trial.length;i++) trial.frames[trial.start+i].level=0;
    reject(trial,good);
}
