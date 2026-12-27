#pragma once
#include <stddef.h>
#include <stdint.h>
namespace spoken {
static constexpr unsigned textBytes=144, answerBytes=600;
// Only the same printable characters that the Japanese endpoint accepts.
// In particular no truncated UTF-8, NUL, control characters or direction changes.
static bool printableText(const char *text,size_t n,bool answer=false) {
    if(!text || !n || n>(answer?answerBytes:textBytes)) return false;
    unsigned count=0;
    bool visible=false;
    for(size_t i=0;i<n;) {
        unsigned u=uint8_t(text[i++]);
        if(u>=128) {
            if(u<194 || u>=240) return false;
            int tail=u>=224?2:1;
            u&=tail==2?15:31;
            if(i+tail>n) return false;
            for(int j=0;j<tail;j++) {
                const uint8_t c=text[i++];
                if((c&192)!=128) return false;
                u=u*64+(c&63);
            }
            if(tail==2 && u<2048) return false;
        }
        if(!((u>=32 && u<=126) || (u>=0x3000 && u<=0x301f) ||
             (u>=0x3030 && u<=0x303f) || (u>=0x3041 && u<=0x3096) ||
             (u>=0x309d && u<=0x30ff) || (u>=0x3400 && u<=0x4dbf) ||
             (u>=0x4e00 && u<=0x9fff) || (u>=0xff01 && u<=0xff9f) ||
             u==0x2026 || u==0x2025 || u==0x2015 || u==0x2013 || u==0x2014 ||
             u==0x201c || u==0x201d || u==0x2018 || u==0x2019 || u==0xffe5 || u==0x2103)) return false;
        if(u!=32 && u!=0x3000) visible=true;
        if(++count>48 && !answer) return false;
    }
    return visible;
}
}
