#pragma once
#include <stdio.h>
#include <string.h>
#include "lesson_text.h"

// Four fixed-width steps fit in the condition field of an existing G rule.
// Each tag has exactly one local interpretation. Never replay raw keystrokes.
namespace lesson {
struct Steps {
    char code[19]{}, label[19]{};
    unsigned trigger=0;
    unsigned count() const { return strlen(code)/4; }
    char kind(unsigned i) const { return code[4*i]; }
    unsigned value(unsigned i) const {
        const char *p=code+4*i+1;
        return (p[0]-'0')*100+(p[1]-'0')*10+(p[2]-'0');
    }
    static bool allowed(char c,unsigned n) {
        switch(c) {
            case 'F': case 'R': case 'T': case 'S': return n>0 && n<=999;
            case 'B': case 'C': case 'W': return n==0;
            default: return false;
        }
    }
    bool add(char c,unsigned n=0) {
        unsigned k=count();
        if(k>=4 || !allowed(c,n)) return false;
        char *p=code+4*k;
        p[0]=c; p[1]='0'+n/100; p[2]='0'+n/10%10; p[3]='0'+n%10; p[4]=0;
        return true;
    }
    void undo() { if(count()) memset(code+4*(count()-1),0,4); }
    bool read(const char (&src)[19],const char (&note)[19],const char (&event)[19]) {
        const size_t len=strnlen(src,19),n=strnlen(note,19);
        if(!len || len>16 || len%4 || n>=19 || (n && !spoken::printableText(note,n)) ||
            event[0]<'0' || event[0]>'4' || event[1]) return false;
        strcpy(code,src); strcpy(label,note); trigger=unsigned(event[0]-'0');
        for(unsigned k=0;k<len;k+=4) {
            for(int j=1;j<4;j++) if(src[k+j]<'0' || src[k+j]>'9') return false;
            if(!allowed(src[k],value(k/4))) return false;
        }
        return true;
    }
    void describe(unsigned i,char (&line)[64]) const {
        char c=kind(i);
        if(c=='B' || c=='W' || c=='C')
            snprintf(line,sizeof line,"%u  %s",i+1,c=='B'?"音を鳴らす":c=='C'?"数える":"確認を待つ");
        else snprintf(line,sizeof line,"%u  %s %u%s",i+1,c=='F'?"集中":c=='R'?"休憩":"通知",value(i),c=='S'?"秒":"分");
    }
};

static const char *eventName(unsigned t) {
    static const char *names[]={"手動","左傾き","右傾き","起こす","周囲 M"};
    return names[t];
}
}
