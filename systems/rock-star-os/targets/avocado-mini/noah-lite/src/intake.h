#pragma once
#include <stdio.h>
#include "outbox.h"

// One confirmed sentence to the intake of Eve (lib/eve-device-intake.ts), without a Mac.
// Not part of the firmware yet: a device has no key of its own, and nothing turns speech into text
// without the Mac. No key, cookie or address is written here. The Link that carries a request has them.
// Link has: Reply post(const char *path, const char *body) and Reply get(const char *path).
namespace intake {
static const char *const path="/api/eve/device-intake";
struct Reply { int code; char id[37], state[8], name[96]; };
// What the owner is told. FULL and DECLINED wait for the owner (Outbox::resend), also after a reboot.
enum Told { NOTHING, MADE, CHECKING, FULL, REFUSED, DECLINED, BROKEN };

// The number of one utterance: UUID version 4 from 16 random bytes.
static inline void number(const uint8_t *random,char out[37]) {
    char *p=out;
    for(int i=0;i<16;i++) {
        if(i==4||i==6||i==8||i==10) *p++='-';
        const uint8_t v=i==6 ? (random[i]&15)|64 : i==8 ? (random[i]&63)|128 : random[i];
        *p++="0123456789abcdef"[v>>4];
        *p++="0123456789abcdef"[v&15];
    }
    *p=0;
}
// Only text the owner confirmed with Enter is in the box, so confirm is always true here.
static inline bool body(const char *id,const char *text,char *out,size_t size) {
    const int head=snprintf(out,size,"{\"id\":\"%s\",\"text\":\"",id);
    if(head<0 || size_t(head)>=size) return false;
    size_t at=head;
    for(;*text;text++) {
        if(uint8_t(*text)<32 || at+3>=size) return false;
        if(*text=='"' || *text=='\\') out[at++]='\\';
        out[at++]=*text;
    }
    static const char tail[]="\",\"confirm\":true}";
    if(at+sizeof tail>size) return false;
    memcpy(out+at,tail,sizeof tail);
    return true;
}
// Anything but a clear state about this very number leaves the request "not known".
// A closed intake, a refused key and a broken line all look like that, so none of them sends twice.
template<class Box> static typename Box::Reply judge(const Reply &r,const char *id) {
    if(strcmp(r.id,id)) return Box::UNKNOWN;
    if(r.code==200 && !strcmp(r.state,"made")) return Box::MADE;
    if((r.code==404 || r.code==409) && !strcmp(r.state,"missing")) return Box::MISSING;
    if(r.code==429 && !strcmp(r.state,"full")) return Box::FULL;
    if((r.code==409 || r.code==422) && !strcmp(r.state,"refused")) return Box::REFUSE;
    return Box::UNKNOWN;
}
// One exchange for the oldest request. The box already remembers the attempt before anything is sent.
template<class Box,class Link> static Told step(Box &box,Link &link,Reply &reply) {
    reply=Reply{};
    const typename Box::Entry *first=box.front();
    if(!box.healthy) return BROKEN;
    if(!first) return NOTHING;
    const typename Box::Entry row=*first;
    const typename Box::Act act=box.next();
    if(act==Box::HELD) return row.state==Box::FULLED ? FULL : row.state==Box::DECLINED ? DECLINED : REFUSED;
    if(act==Box::IDLE) return BROKEN;
    if(act==Box::SEND) {
        char json[400];
        if(!body(row.id,row.text,json,sizeof json)) return BROKEN;
        reply=link.post(path,json);
    } else {
        char ask[80];
        snprintf(ask,sizeof ask,"%s?id=%s",path,row.id);
        reply=link.get(ask);
    }
    typename Box::Reply answer=judge<Box>(reply,row.id);
    // Asked and not there: the next step sends the same number. Sent and turned down: the owner decides.
    if(answer==Box::MISSING && act==Box::SEND) answer=Box::DECLINE;
    if(!box.answer(row.id,answer)) return box.healthy && !box.front() ? NOTHING : BROKEN;   // cleared meanwhile
    if(answer==Box::MADE) return MADE;
    if(answer==Box::FULL) return FULL;
    if(answer==Box::REFUSE) return REFUSED;
    return answer==Box::DECLINE ? DECLINED : CHECKING;
}
static inline const char *line(Told told) {
    switch(told) {
        case MADE: return "つくった: ";   // the name follows
        case CHECKING: return "できたか確かめ中";
        case FULL: return "今日の上限です。残してあります";
        case REFUSED: return "作れない依頼です。Delで消せます";
        case DECLINED: return "作れませんでした。残してあります";
        case BROKEN: return "依頼の置き場の誤り";
        default: return "";
    }
}
}
