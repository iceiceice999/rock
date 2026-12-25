#pragma once
#include "work_board.h"

namespace work {
// Same copywriting assumptions as the Mac. Never subtract unverified amounts.
constexpr uint32_t goalYen=700000;
struct Plan {
    unsigned units,price,margin,orders,proposals;
};
inline Plan plan(unsigned units) {
    if(!units || units>10) return {};
    const unsigned price=8000*units;
    const unsigned margin=price-price*22/100-price/10-1160*units-3000;
    const unsigned orders=(goalYen+margin-1)/margin;
    return {units,price,margin,orders,orders*10};
}

// The trial against the operator's own target is for the owner's prototype only.
// A device built without this flag never shows or reports it.
#ifdef NOAH_OWNER_PROTOTYPE
constexpr bool ownerTrial=true;
#else
constexpr bool ownerTrial=false;
#endif
// J on the overview. 0: overview, 1 to 3: trials, 4: the development lead.
inline unsigned nextScenario(unsigned now,bool lead) {
    if(ownerTrial) return (now+1)%(lead?5:4);
    return lead && !now?4:0;
}

// USB format: role, public id, budget ceiling, applicants, days, observed Unix time.
// Never accept URLs, titles, commands or client data. Development work has no
// fixed deliverable here and stays as a single volatile review item.
inline bool parseLead(const char *s,Lead &result,bool &development) {
    const char *sep=strchr(s,' ');
    if(!sep || sep==s || sep-s>8) return false;
    Lead entry{};
    development=sep-s==3 && !strncmp(s,"dev",3);
    for(unsigned i=COPY;i<=QA;i++)
        if(size_t(sep-s)==strlen(offers[i].name) && !strncmp(s,offers[i].name,sep-s))
            entry.kind=Kind(i);
    if(!development && entry.kind==NONE) return false;
    const uint32_t limits[]={999999999,10000000,65535,365,4102444800u};
    uint32_t values[5];
    s=sep+1;
    for(unsigned i=0;i<5;i++) {
        const char *end=strchr(s,' ');
        if((i==4)==bool(end)) return false;
        size_t length=end?size_t(end-s):strlen(s);
        if(!length || length>10 || (length>1 && s[0]=='0')) return false;
        char digits[11]={};
        memcpy(digits,s,length);
        values[i]=numeric(digits,limits[i]);
        if(values[i]>limits[i]) return false;
        if(end) s=end+1;
    }
    if(!values[0] || !values[1] || !values[3] || values[4]<1767225600u) return false;
    entry.id=values[0]; entry.ceiling=values[1]; entry.count=values[2];
    entry.days=values[3]; entry.seen=values[4];
    result=entry;
    return true;
}
}
