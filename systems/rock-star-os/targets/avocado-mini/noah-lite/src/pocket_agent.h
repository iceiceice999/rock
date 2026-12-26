#pragma once
#include <esp_rom_crc.h>
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdio.h>
#include "lesson.h"

// Owner-defined, offline Eve rules. Nothing in a rule is executable code or a network destination.
namespace pocket {
enum Kind : uint8_t { CONTAINS, AT_LEAST, REPLACE, REMIND, ROUTINE };
static constexpr unsigned capacity=8, width=18;
static bool number(const char *s,uint32_t &value) {
    if(!*s || strlen(s)>9) return false;
    value=0;
    for(;*s;s++) {
        if(*s<'0'||*s>'9') return false;
        value=10*value+(*s-'0');
    }
    return true;
}
template<size_t N> static bool printable(const char (&s)[N]) {
    const size_t n=strnlen(s,N);
    if(!n || n==N || s[0]==' ' || s[n-1]==' ') return false;
    for(size_t i=0;i<n;i++) if(s[i]<32 || s[i]>126) return false;
    return true;
}

struct Rule {
    Kind kind;
    char name[13],condition[width+1],yes[width+1],no[width+1];
    bool branches() const { return kind==CONTAINS || kind==AT_LEAST; }
    bool validCondition() const {
        uint32_t n=0;
        if(!printable(condition)) return false;
        if(kind==REMIND) return number(condition,n) && n>=1 && n<=1440;
        return kind!=AT_LEAST || number(condition,n);
    }
    bool valid() const {
        if(kind==ROUTINE) {
            lesson::Steps steps;
            return printable(name) && steps.read(condition,yes,no);
        }
        return kind<=REMIND && printable(name) && validCondition() && printable(yes)
            && (branches()?printable(no):!no[0]);
    }
    // All operands fit one row. The result of replacing the first match fits two.
    bool apply(const char *input,char (&out)[2*width+1]) const {
        if(!valid() || kind>=REMIND || !*input || strlen(input)>width) return false;
        const char *match=strstr(input,condition);
        if(kind==REPLACE) {
            if(match) snprintf(out,sizeof out,"%.*s%s%s",int(match-input),input,yes,match+strlen(condition));
            else strcpy(out,input);
        } else if(kind==AT_LEAST) {
            uint32_t amount=0,threshold=0;
            if(!number(input,amount) || !number(condition,threshold)) return false;
            strcpy(out,amount>=threshold ? yes : no);
        } else strcpy(out,match ? yes : no);
        return true;
    }
};

// Versioned extension of the existing alternating journal. Never overwrite unreadable data.
struct Library {
    uint32_t magic,count;
    Rule items[capacity];
    uint32_t crc;
    static constexpr uint32_t version=0x31414750;
    uint32_t checksum() const {
        return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(this),offsetof(Library,crc));
    }
    bool duplicate(const char *name,unsigned skip=capacity) const {
        for(unsigned i=0;i<count;i++) if(i!=skip && !strcmp(name,items[i].name)) return true;
        return false;
    }
    int binding(unsigned event,unsigned skip=capacity) const {
        for(unsigned i=0;i<count;i++)
            if(i!=skip && items[i].kind==ROUTINE && event && items[i].no[0]=='0'+int(event)) return int(i);
        return -1;
    }
    bool valid() const {
        if(magic!=version || count>capacity || crc!=checksum()) return false;
        for(unsigned i=0;i<count;i++)
            if(!items[i].valid() || duplicate(items[i].name,i) ||
               (items[i].kind==ROUTINE && binding(items[i].no[0]-'0',i)>=0)) return false;
        return true;
    }
    template<class Disk> bool load(const Disk &disk) {
        static_assert(sizeof(Library)<=Disk::localSize,"Local Agent library is too large");
        *this=Library{};
        size_t i=0;
        while(i<Disk::localSize && disk.local[i]==0xff) ++i;
        if(i==Disk::localSize) return true;
        memcpy(this,disk.local,sizeof *this);
        if(valid()) {
            for(i=sizeof *this;i<Disk::localSize;i++) if(disk.local[i]!=0xff) return false;
            return true;
        }
        *this=Library{};
        return false;
    }
    // Called only after the explicit save/delete screen. Re-read before and after committing.
    template<class Disk> bool commit(Disk &disk,unsigned index,const Rule *replacement) {
        if(index>count || index>=capacity || (!replacement && index==count)) return false;
        if(replacement && (!replacement->valid() || duplicate(replacement->name,index))) return false;
        Library next{};
        if(!next.load(disk) || memcmp(this,&next,sizeof next)) return false;
        if(replacement) {
            if(index==count) ++next.count;
            next.items[index]=*replacement;
        } else {
            for(unsigned i=index+1;i<count;i++) next.items[i-1]=next.items[i];
            next.items[--next.count]=Rule{};
        }
        next.magic=version;
        next.crc=next.checksum();
        if(!next.valid()) return false;
        uint8_t bytes[Disk::localSize];
        memset(bytes,0xff,sizeof bytes);
        memcpy(bytes,&next,sizeof next);
        return disk.saveLocal(bytes) && load(disk) && !memcmp(this,&next,sizeof next);
    }
};
static_assert(sizeof(Rule)==71 && sizeof(Library)==580,"Local Agent record layout changed");
}
