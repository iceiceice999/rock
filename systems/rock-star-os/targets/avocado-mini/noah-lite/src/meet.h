#pragma once
#include <stdint.h>
#include <string.h>

// Receive works from people nearby. Off by default. Not included by main.cpp:
// there is no signing key or fetch endpoint yet, so the device has no radio path here.
//
// On air: a random tag, then (only to a device that is also on) a work number,
// the maker's display name and Noah's signature. Never an owner, a place, a time
// or program content. Nothing here talks to a server or runs a received work.
namespace meet {
// Candidate values.
constexpr uint32_t beaconMs=5000, tagMs=600000, dayMs=86400000, verifyMs=1000, answerMs=1000;
constexpr unsigned perDay=20, slots=40, nameBytes=32;
constexpr uint8_t version=1;
enum Type : uint8_t { BEACON=1, CARD=2 };

struct __attribute__((packed)) Beacon {
    char magic[3]; uint8_t version, type; uint8_t tag[8];
};
struct __attribute__((packed)) Work {
    uint8_t id[16];
    char maker[nameBytes+1];
};
struct __attribute__((packed)) Card {
    char magic[3]; uint8_t version, type; uint8_t to[8];
    Work work;
    uint8_t signature[64];
};
static_assert(sizeof(Card)<=250,"One ESP-NOW frame");

struct Port {
    void *context;
    void (*send)(void*,const uint8_t*,size_t);
    void (*random)(void*,uint8_t*,size_t);
    // Signature by Noah over the domain below followed by the Work bytes.
    // Null (no key on this device) keeps the feature off.
    bool (*verify)(void*,const uint8_t *message,size_t,const uint8_t *signature);
};
constexpr char domain[]="noah-meet-v1";
constexpr size_t signedBytes=sizeof domain+sizeof(Work);
inline void message(const Work &w,uint8_t out[signedBytes]) {
    memcpy(out,domain,sizeof domain);
    memcpy(out+sizeof domain,&w,sizeof w);
}
// Shown on the panel as plain text: no controls, and zero after the end.
inline bool named(const Work &w) {
    size_t n=0;
    while(n<sizeof w.maker && w.maker[n]) {
        if((unsigned char)w.maker[n]<32 || w.maker[n]==127) return false;
        ++n;
    }
    if(!n || n==sizeof w.maker) return false;
    for(;n<sizeof w.maker;n++) if(w.maker[n]) return false;
    return true;
}
enum State : uint8_t { EMPTY, WAITING, OPENED, REMOVED };
struct Item { Work work; State state; };

class Meet {
    Port port;
    bool on=false, giving=false, ticked=false, verified=false, answered=false;
    Card mine{};
    uint8_t tag[8]{}, before[8]{}, given[16][8]{};
    uint8_t givenAt=0, next=0;
    uint32_t beaconAt=0, tagAt=0, dayAt=0, verifyAt=0, answerAt=0;
    unsigned today=0;

    static void head(char *magic) { memcpy(magic,"NMT",3); }
    void renew(uint32_t now) {
        memcpy(before,tag,sizeof tag);
        port.random(port.context,tag,sizeof tag);
        tagAt=now;
    }
    int find(const uint8_t *id) const {
        for(unsigned i=0;i<slots;i++) if(items[i].state!=EMPTY && !memcmp(items[i].work.id,id,16)) return int(i);
        return -1;
    }
    // An unopened work is never evicted. Opened or removed ones make room in order.
    int room() const {
        for(unsigned i=0;i<slots;i++) if(items[i].state==EMPTY) return int(i);
        for(unsigned i=0;i<slots;i++) {
            const unsigned at=(next+i)%slots;
            if(items[at].state!=WAITING) return int(at);
        }
        return -1;
    }
    void answer(const Beacon &b,uint32_t now) {
        if(!giving || !memcmp(b.tag,tag,sizeof tag)) return;
        for(auto &old:given) if(!memcmp(old,b.tag,sizeof b.tag)) return;
        // Invented tags must not keep the radio busy. A real device asks again.
        if(answered && now-answerAt<answerMs) return;
        answered=true; answerAt=now;
        memcpy(given[givenAt++%16],b.tag,sizeof b.tag);
        memcpy(mine.to,b.tag,sizeof b.tag);
        port.send(port.context,reinterpret_cast<const uint8_t*>(&mine),sizeof mine);
    }
    bool take(const Card &c,uint32_t now) {
        if(memcmp(c.to,tag,sizeof tag) && memcmp(c.to,before,sizeof before)) return false;
        if(!named(c.work) || find(c.work.id)>=0) return false;
        if(today && now-dayAt>=dayMs) today=0;
        const int slot=room();
        if(today>=perDay || slot<0) return false;
        // Forged cards must not keep the processor busy.
        if(verified && now-verifyAt<verifyMs) return false;
        verified=true; verifyAt=now;
        uint8_t bytes[signedBytes];
        message(c.work,bytes);
        if(!port.verify(port.context,bytes,sizeof bytes,c.signature)) return false;
        if(!today) dayAt=now;
        ++today;
        next=uint8_t((slot+1)%slots);
        items[slot]={c.work,WAITING};
        return true;
    }
public:
    Item items[slots]{};
    explicit Meet(Port p):port(p){}
    bool active() const { return on; }
    // Only the owner's key press calls this.
    bool enable(bool value,uint32_t now) {
        if(value==on) return true;
        if(value && (!port.send || !port.random || !port.verify)) return false;
        on=value; ticked=false;
        // Old tags are forgotten in both directions, so sessions cannot be joined.
        memset(tag,0,sizeof tag); memset(before,0,sizeof before);
        memset(given,0,sizeof given); givenAt=0;
        if(on) { renew(now); memcpy(before,tag,sizeof tag); }
        return true;
    }
    // A work its maker chose to hand out, already signed. Null stops giving.
    bool give(const Work *work,const uint8_t *signature) {
        giving=false;
        mine=Card{};
        if(!work) return true;
        if(!signature || !named(*work) || !port.verify) return false;
        uint8_t bytes[signedBytes];
        message(*work,bytes);
        if(!port.verify(port.context,bytes,sizeof bytes,signature)) return false;
        head(mine.magic); mine.version=version; mine.type=CARD;
        mine.work=*work;
        memcpy(mine.signature,signature,sizeof mine.signature);
        return giving=true;
    }
    void tick(uint32_t now) {
        if(!on) return;
        if(now-tagAt>=tagMs) renew(now);
        if(ticked && now-beaconAt<beaconMs) return;
        ticked=true; beaconAt=now;
        Beacon b{};
        head(b.magic); b.version=version; b.type=BEACON;
        memcpy(b.tag,tag,sizeof tag);
        port.send(port.context,reinterpret_cast<const uint8_t*>(&b),sizeof b);
    }
    // Returns true only when a new work was kept for the owner to look at.
    bool receive(const uint8_t *data,size_t size,uint32_t now) {
        if(!on || size<5 || memcmp(data,"NMT",3) || data[3]!=version) return false;
        if(data[4]==BEACON && size==sizeof(Beacon)) {
            Beacon b; memcpy(&b,data,sizeof b); answer(b,now);
        } else if(data[4]==CARD && size==sizeof(Card)) {
            Card c; memcpy(&c,data,sizeof c); return take(c,now);
        }
        return false;
    }
    // The owner's choice. Opening only marks the entry; fetching and running are separate steps.
    bool open(unsigned i) { return mark(i,OPENED); }
    bool remove(unsigned i) { return mark(i,REMOVED); }
private:
    bool mark(unsigned i,State s) {
        if(i>=slots || items[i].state==EMPTY || items[i].state==REMOVED) return false;
        items[i].state=s;
        return true;
    }
};
}
