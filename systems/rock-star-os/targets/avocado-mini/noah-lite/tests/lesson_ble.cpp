// Synthetic GATT callbacks. No microphone, radio, network or user data.
#include "../src/lesson_ble.h"
#include <algorithm>
#include <cassert>
#include <initializer_list>
#include <string>

static void frame(LessonBle &link,std::initializer_list<uint8_t> data,
                  uint16_t peer=1,bool secure=true) {
    link.receive(peer,secure,data.begin(),data.size());
}
static void transfer(LessonBle &link,const std::string &text,unsigned chunk) {
    char out[145]{};
    uint8_t packet[20]={0,uint8_t(text.size())};
    for(size_t i=0;i<text.size();) {
        const size_t n=std::min<size_t>(chunk,text.size()-i);
        memcpy(packet+2,text.data()+i,n);
        link.receive(1,true,packet,n+2);
        ++packet[0];
        i+=n;
        if(i<text.size()) assert(link.poll(out)==0 && !out[0]);
    }
}
int main() {
    LessonBle link;
    char out[145]{};
    assert(!link.passkey() && link.poll(out)<0);
    frame(link,{0,1,'x'});
    assert(link.poll(out)<0);
    std::string limit;
    for(int i=0;i<48;i++) limit+="声";
    assert(limit.size()==144);
    for(unsigned chunk=1;chunk<=18;chunk++) {
        for(auto text:{std::string("集中と言ったら25分計って"),limit,std::string("A")}) {
            assert(link.begin() && !link.begin());
            transfer(link,text,chunk);
            // Another draft, even before the first poll, cannot replace it.
            frame(link,{0,1,'B'});
            link.disconnected(1);
            assert(link.poll(out)==1 && text==out);
            assert(link.poll(out)<0 && !link.begin());
            link.end();
            link.end();
            assert(!link.passkey());
        }
    }
    auto rejected=[&]() {
        assert(link.poll(out)<0);
        frame(link,{0,1,'x'});
        assert(link.poll(out)<0);
        link.end();
        assert(link.begin());
    };
    assert(link.begin());
    frame(link,{0,1,'x'},1,false); rejected();
    frame(link,{0,1,'x'},2); rejected();
    frame(link,{0,0,'x'}); rejected();
    frame(link,{1,1,'a'}); rejected();
    frame(link,{0,2}); rejected();
    frame(link,{0,145,'a'}); rejected();
    frame(link,{0,1,'a','b'}); rejected();
    uint8_t tooLong[21]={0,19};
    link.receive(1,true,tooLong,sizeof tooLong); rejected();
    link.receive(1,true,nullptr,3); rejected();
    frame(link,{0,2,'a'}); frame(link,{0,2,'b'}); rejected();
    frame(link,{0,2,'a'}); frame(link,{2,2,'b'}); rejected();
    frame(link,{0,2,'a'}); frame(link,{1,3,'b'}); rejected();
    frame(link,{0,2,'a'}); frame(link,{1,2,'b'},2); rejected();
    frame(link,{0,2,'a'}); frame(link,{1,2,'b'},1,false); rejected();
    frame(link,{0,2,'a'}); link.checked(1,false); rejected();
    frame(link,{0,2,'a'}); link.joined(2); rejected();
    frame(link,{0,2,'a'}); link.disconnected(1); rejected();
    frame(link,{0,2,'a'}); link.end();
    assert(link.begin());
    frame(link,{1,2,'b'}); rejected();
    frame(link,{0,1,'a'}); link.end();
    assert(link.poll(out)<0 && link.begin());
    // Reject truncated and overlong encodings, controls, concealed suffix,
    // unsupported direction changes, blank strings and more than 48 glyphs.
    frame(link,{0,2,0xe3,0x81}); rejected();
    frame(link,{0,2,0xc0,0x80}); rejected();
    frame(link,{0,1,'\n'}); rejected();
    frame(link,{0,3,'a',0,'b'}); rejected();
    frame(link,{0,4,'a',0xe2,0x80,0xae}); rejected();
    frame(link,{0,1,' '}); rejected();
    transfer(link,std::string(49,'x'),18); rejected();
    transfer(link,"5分",1);
    assert(link.poll(out)==1 && std::string(out)=="5分");
    link.end();
}
