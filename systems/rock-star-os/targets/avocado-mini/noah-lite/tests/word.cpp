#include "../src/word.h"
#include <cassert>
#include <cstdio>

Word make(int duration,int note,float gain) {
    Word w{};
    for(int i=0;i<128;i++){
        int16_t p[400]{};
        for(int j=0;j<400;j++){
            float x=j*6.2831853f/16000;
            if(i>=16 && i<16+duration) {
                float freq=(i-16)*2<duration?note:note*2;
                p[j]=int16_t(gain*(sin(x*freq)+.6f*sin(x*freq*1.6f)));
            }
        }
        w.push(p);
    }
    return w;
}
int main(){
    Word ref=make(23,330,1200), slower=make(30,330,600);
    Word silence=make(0,100,0), tick=make(2,330,1600), noise=make(90,330,1200);
    Word other=make(23,2000,1200);
    ref.frames[90].level=30000; // isolated click outside word
    assert(ref.trim() && slower.trim() && other.trim());
    assert(!silence.trim() && !tick.trim() && !noise.trim());
    printf("same %d different %d\n",ref.distance(slower),ref.distance(other));
    assert(ref.distance(slower)<=385 && ref.distance(other)>385);
    Wave w{};
    for(int i=0;i<4;i++) assert(!w.step(10,70,true));
    assert(!w.step(100,70,true) && !w.step(120,70,true));
    assert(!w.step(100,70,false));
    for(int i=0;i<4;i++) assert(!w.step(10,70,true));
    assert(!w.step(100,70,true) && !w.step(30,70,true) && !w.step(90,70,true));
    assert(w.step(120,70,true));
    for(int i=0;i<8;i++) assert(!w.step(100,70,true));
    puts("wave and isolated signal checks OK");
}
