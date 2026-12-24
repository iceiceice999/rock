#pragma once
// Streaming public-text-signature-v1. No program, credentials or files on the wire.
namespace share {
struct Signature {
    uint32_t mul[64], add[64], low[64];
    uint16_t window[5];
    unsigned used, units;
    bool space;
    void begin() {
        uint32_t x=0x9e3779b9;
        auto next=[&]() { x^=x<<13; x^=x>>17; x^=x<<5; return x; };
        for(unsigned i=0;i<64;i++) {
            mul[i]=next()|1; add[i]=next(); low[i]=UINT32_MAX;
        }
        used=units=0; space=false;
    }
    void hashWindow() {
        uint32_t h=0x811c9dc5;
        for(unsigned i=0;i<used;i++) {
            h=(h^(window[i]&255))*0x01000193u;
            h=(h^(window[i]>>8))*0x01000193u;
        }
        for(unsigned i=0;i<64;i++) {
            uint32_t v=h*mul[i]+add[i];
            if(v<low[i]) low[i]=v;
        }
    }
    void push(uint16_t c) {
        if(used==5) { memmove(window,window+1,8); --used; }
        window[used++]=c;
        if(used==5) hashWindow();
    }
    void feed(uint16_t c) {
        ++units;
        if(c<=32 || c==127 || c==0x3000) { space=used!=0; return; }
        if(space) push(32);
        space=false;
        push(c>=65 && c<=90 ? c+32 : c);
    }
};
static Signature sig;
static unsigned tag, request, pairs, docs, served;
static uint32_t last;
static bool available() {
    return healthy && storage.team.live.computing && panel::mode==panel::HOME && !inbox::busy;
}
static void tick() {
    if(!available() || millis()-last>3000) tag=0;
    if(!storage.team.live.computing) request=0;
}
static bool receive(char *line) {
    if(strncmp(line,"POOL ",5)) return false;
    tick();
    unsigned id, offset, n;
    int pos=0;
    if(!strcmp(line,"POOL STATUS")) {
        Serial.printf("POOL STATUS %u %u %u %u %u\n",unsigned(available()),request,docs,pairs,served);
    } else if(!available()) Serial.println("POOL BUSY");
    else if(sscanf(line,"POOL ASK %8x%n",&id,&pos)==1 && !line[pos] && id) {
        if(request!=id) { request=id; docs=pairs=0; }
        Serial.printf("POOL ASK %08x %lu\n",id,(unsigned long)storage.team.live.checked);
    } else if(sscanf(line,"POOL DONE %8x %3u %3u%n",&id,&n,&offset,&pos)==3 &&
              !line[pos] && id && id==request && n && n<=256 && offset<=400 && offset<=n*(n-1)/2) {
        docs=n; pairs=offset;
        Serial.printf("POOL DONE %08x %u %u\n",id,n,offset);
    } else if(sscanf(line,"POOL BEGIN %8x%n",&id,&pos)==1 && !line[pos] && id) {
        tag=id; sig.begin(); last=millis();
        Serial.printf("POOL ACK %08x 0\n",tag);
    } else if(sscanf(line,"POOL DATA %8x %4u %n",&id,&offset,&pos)==2 && id && id==tag &&
              offset==sig.units && pos>0 && (n=strlen(line+pos)) && n<=192 && n%4==0 &&
              offset+n/4<=8192 && strspn(line+pos,"0123456789abcdef")==n) {
        for(unsigned i=0;i<n;i+=4) {
            unsigned c=0;
            for(unsigned j=0;j<4;j++) {
                char a=line[pos+i+j]; c=c*16+(a<='9'?a-'0':a-'a'+10);
            }
            sig.feed(c);
        }
        last=millis();
        Serial.printf("POOL ACK %08x %u\n",tag,sig.units);
    } else if(sscanf(line,"POOL END %8x %4u%n",&id,&offset,&pos)==2 && !line[pos] &&
              id && id==tag && offset && offset==sig.units) {
        if(sig.used<5) sig.hashWindow();
        Serial.printf("POOL SIG %08x ",tag);
        for(auto v:sig.low) Serial.printf("%08lx",(unsigned long)v);
        Serial.println(); ++served; tag=0;
    } else Serial.println("POOL REJECT");
    return true;
}
}
