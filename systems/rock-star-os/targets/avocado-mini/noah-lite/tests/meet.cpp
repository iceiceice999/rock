// Host test with a synthetic radio and signature. No real key, radio or person.
#include <cassert>
#include <cstdio>
#include <string>
#include <vector>
#include "../src/meet.h"
using namespace meet;
struct Air {
    std::vector<std::string> sent;
    uint32_t seed; unsigned checks=0;
    explicit Air(uint32_t s):seed(s){}
};
static void sum(const uint8_t *m,size_t n,uint8_t out[64]) {
    uint32_t h=2166136261u;
    for(size_t i=0;i<n;i++) h=(h^m[i])*16777619u;
    for(unsigned i=0;i<64;i++) { h=(h^i)*16777619u; out[i]=uint8_t(h>>24); }
}
static Port port(Air &a) {
    return {&a,
        [](void *c,const uint8_t *d,size_t n){static_cast<Air*>(c)->sent.emplace_back(reinterpret_cast<const char*>(d),n);},
        [](void *c,uint8_t *d,size_t n){auto &s=static_cast<Air*>(c)->seed;while(n--){s=s*1103515245u+12345;*d++=uint8_t(s>>16);}},
        [](void *c,const uint8_t *m,size_t n,const uint8_t *s){++static_cast<Air*>(c)->checks;uint8_t e[64];sum(m,n,e);return !memcmp(e,s,64);}};
}
static Work work(unsigned n,const char *maker="Aki") {
    Work w{}; memcpy(w.id,&n,sizeof n); w.id[15]=1; strcpy(w.maker,maker); return w;
}
static void sign(const Work &w,uint8_t out[64]) { uint8_t m[signedBytes]; message(w,m); sum(m,sizeof m,out); }
static const uint8_t *raw(const std::string &s){return reinterpret_cast<const uint8_t*>(s.data());}
static std::string card(const std::string &beacon,const Work &w,bool good=true) {
    Card c{}; memcpy(c.magic,"NMT",3); c.version=1; c.type=CARD;
    memcpy(c.to,beacon.data()+5,8); c.work=w; sign(w,c.signature);
    if(!good) c.signature[7]^=1;
    return std::string(reinterpret_cast<char*>(&c),sizeof c);
}
int main() {
    uint8_t signature[64];
    const Work shown=work(7,"あき");
    sign(shown,signature);

    // Off (default): not one frame, whatever arrives and however long it runs.
    Air quiet(1), other(2);
    Meet off(port(quiet)), peer(port(other));
    assert(!off.active() && off.give(&shown,signature) && peer.enable(true,0));
    peer.tick(0);
    assert(other.sent.size()==1);
    for(uint32_t t=0;t<dayMs;t+=60000) { off.tick(t); assert(!off.receive(raw(other.sent[0]),other.sent[0].size(),t)); }
    assert(quiet.sent.empty());
    // Without a verification key it cannot be turned on.
    Port keyless=port(quiet); keyless.verify=nullptr;
    Meet none(keyless);
    assert(!none.enable(true,0) && !none.active());

    // Both on: one card per tag, holding only a number, a name and a signature.
    assert(off.enable(true,0));
    assert(!off.receive(raw(other.sent[0]),other.sent[0].size(),1) && quiet.sent.size()==1);
    off.receive(raw(other.sent[0]),other.sent[0].size(),2);
    assert(quiet.sent.size()==1 && quiet.sent[0].size()==sizeof(Card));
    assert(peer.receive(raw(quiet.sent[0]),sizeof(Card),5));
    assert(peer.items[0].state==WAITING && !strcmp(peer.items[0].work.maker,"あき"));
    // The whole frame, so an added field (owner, place, time) fails here.
    assert(sizeof(Beacon)==3+1+1+8 && sizeof(Card)==3+1+1+8+16+33+64);
    assert(quiet.sent[0]==card(other.sent[0],shown));
    // Received twice: one item. Received work never opens by itself.
    for(uint32_t t=2000;t<9000;t+=1000) assert(!peer.receive(raw(quiet.sent[0]),sizeof(Card),t));
    peer.tick(400000);
    assert(peer.items[1].state==EMPTY && peer.items[0].state==WAITING);
    assert(peer.open(0) && peer.items[0].state==OPENED && !peer.open(1) && !peer.open(999));
    assert(peer.remove(0) && !peer.open(0) && !peer.receive(raw(quiet.sent[0]),sizeof(Card),10000));

    // A wrong signature, a changed name, another recipient and damaged frames are dropped.
    Air a(3); Meet m(port(a));
    assert(m.enable(true,0)); m.tick(0);
    const auto hello=a.sent.back();
    uint32_t t=1000;
    assert(!m.receive(raw(card(hello,work(1),false)),sizeof(Card),t));
    auto changed=card(hello,work(1)); changed[13+16]='B';
    assert(!m.receive(raw(changed),sizeof(Card),t+=1000));
    assert(!m.receive(raw(card(other.sent[0],work(1))),sizeof(Card),t+=1000));
    const auto good=card(hello,work(1));
    for(size_t n=0;n<good.size();n++) assert(!m.receive(raw(good),n,t+=1000));
    for(auto name:{"","a\nb","\x7f"}) assert(!m.receive(raw(card(hello,work(1,name))),sizeof(Card),t+=1000));
    Work tail=work(1); tail.maker[20]='x';
    assert(!m.receive(raw(card(hello,tail)),sizeof(Card),t+=1000));
    // A flood of forgeries costs at most one check per second.
    const auto checks=a.checks;
    t+=1000;
    for(unsigned i=0;i<500;i++) m.receive(raw(card(hello,work(9),false)),sizeof(Card),t+i);
    assert(a.checks==checks+1);

    // Twenty a day. The next day starts again, and unopened works are never lost.
    Air b(4); Meet day(port(b));
    assert(day.enable(true,0)); day.tick(0);
    unsigned kept=0;
    for(unsigned i=1;i<=30;i++) kept+=day.receive(raw(card(b.sent.back(),work(i))),sizeof(Card),i*1000);
    assert(kept==perDay);
    for(unsigned d=1;d<=3;d++) {
        const uint32_t at=d*(dayMs+60000);
        day.tick(at);
        for(unsigned i=1;i<=30;i++) kept+=day.receive(raw(card(b.sent.back(),work(100*d+i))),sizeof(Card),at+i*1000);
        assert(kept==(d==1?2*perDay:slots));
    }
    assert(day.items[0].state==WAITING && day.open(0));
    const uint32_t later=5*(dayMs+60000);
    day.tick(later);
    assert(day.receive(raw(card(b.sent.back(),work(999))),sizeof(Card),later+1000));

    // Invented tags get at most one card per second, and none are lost for good.
    Air d(6); Meet giver(port(d));
    sign(shown,signature);
    assert(giver.give(&shown,signature) && giver.enable(true,0));
    Beacon ask{}; memcpy(ask.magic,"NMT",3); ask.version=1; ask.type=BEACON;
    for(unsigned i=1;i<=500;i++) {
        memcpy(ask.tag,&i,sizeof i);
        giver.receive(reinterpret_cast<const uint8_t*>(&ask),sizeof ask,i);
    }
    assert(d.sent.size()==1);
    giver.receive(reinterpret_cast<const uint8_t*>(&ask),sizeof ask,2000);
    assert(d.sent.size()==2);

    // The tag changes, and turning off stops the radio at once.
    Air c(5); Meet moving(port(c));
    assert(moving.enable(true,0));
    for(uint32_t at=0;at<=2*tagMs;at+=beaconMs) moving.tick(at);
    assert(c.sent.front()!=c.sent.back());
    const auto count=c.sent.size();
    assert(moving.enable(false,0)); moving.tick(3*tagMs);
    assert(c.sent.size()==count);
    // A card that is not signed cannot be handed out.
    signature[0]^=1;
    assert(!moving.give(&shown,signature));
    puts("meet ok");
}
