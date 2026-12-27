#pragma once
#include "lesson.h"

namespace lesson {
// A small, closed grammar for the same actions as the local editor. Parse the
// entire transcript before offering a draft. Never extract a command from the
// middle of a sentence or fall back to a shorter interpretation on error.
class Japanese {
    const char *p;
    Steps draft{};
    bool joins=false;

    void spaces() {
        while(*p==' ' || !strncmp(p,"　",3)) p+=*p==' ' ? 1 : 3;
    }
    bool take(const char *s) {
        const size_t n=strlen(s);
        if(strncmp(p,s,n)) return false;
        p+=n;
        spaces();
        return true;
    }
    bool comma() { return take("、") || take("，") || take(","); }

    // Only 1..999 fit in a step. Support decimal digits (including full-
    // width) and kanji in descending place order, e.g. 百二十五.
    unsigned number() {
        unsigned value=0,digits=0;
        while(digits<3) {
            if(*p>='0' && *p<='9') {
                value=value*10+unsigned(*p++-'0');
            } else if(uint8_t(*p)==0xef && uint8_t(p[1])==0xbc &&
                      uint8_t(p[2])>=0x90 && uint8_t(p[2])<=0x99) {
                value=value*10+unsigned(uint8_t(p[2])-0x90);
                p+=3;
            } else break;
            ++digits;
        }
        if(digits) { spaces(); return value; }
        static const char units[]="一二三四五六七八九";
        unsigned previous=1000;
        for(;;) {
            unsigned d=0;
            for(unsigned i=0;i<9;i++) if(!strncmp(p,units+3*i,3)) {
                d=i+1; p+=3; break;
            }
            const unsigned place=take("百")?100:take("十")?10:1;
            if(place>=previous) return 0;
            if(place==1) { spaces(); return value+d; }
            value+=(d?d:1)*place;
            previous=place;
        }
    }

    // Only literal short names are displayable. No reinterpretation of
    // long names, additional clauses, quotes or time expressions as labels.
    bool nameBefore(const char *marker) {
        if(*draft.label) return false;
        const char *match=strstr(p,marker);
        if(!match) return false;
        const char *end=match;
        const char *start=p;
        while(end>start && end[-1]==' ') --end;
        if(end-start>=6 && ((!strncmp(start,"「",3) && !strncmp(end-3,"」",3)) ||
                            (!strncmp(start,"『",3) && !strncmp(end-3,"』",3)))) {
            start+=3;
            end-=3;
        }
        if(start==end || end-start>18) return false;
        unsigned chars=0;
        for(const char *q=start;q<end;) {
            if(++chars>6) return false;
            if((*q>='a' && *q<='z') || (*q>='A' && *q<='Z')) { ++q; continue; }
            // UTF-8 was checked by printableText. Only kana and CJK here.
            if(end-q<3) return false;
            const unsigned u=((uint8_t(q[0])&15)<<12)|((q[1]&63)<<6)|(q[2]&63);
            if(!((u>=0x3041 && u<=0x3096) || (u>=0x30a1 && u<=0x30fa) ||
                 u==0x30fc || (u>=0x4e00 && u<=0x9fff))) return false;
            q+=3;
        }
        memcpy(draft.label,start,end-start);
        if(strstr(draft.label,"分後") || strstr(draft.label,"秒後") ||
           strstr(draft.label,"または") || strstr(draft.label,"じゃなく") ||
           strstr(draft.label,"やめて") || strstr(draft.label,"ない")) return false;
        p=match+strlen(marker);
        spaces();
        return true;
    }

    bool prefix() {
        if(take("左に傾けたら") || take("左に傾けると") || take("左にかたむけたら") ||
           take("本体を左に傾けたら")) draft.trigger=1;
        else if(take("右に傾けたら") || take("右に傾けると") || take("右にかたむけたら") ||
                take("本体を右に傾けたら")) draft.trigger=2;
        else if(take("起こしたら") || take("本体を起こしたら") || take("上辺を起こしたら")) draft.trigger=3;
        else if(take("周囲に動きがあったら") || take("周りに動きがあったら") ||
                take("周囲が動いたら") || take("周りが動いたら") || take("動きを検知したら")) draft.trigger=4;
        else if(strstr(p,"と言ったら")) return nameBefore("と言ったら");
        else if(strstr(p,"といったら")) return nameBefore("といったら");
        else if(strstr(p,"って言ったら")) return nameBefore("って言ったら");
        else if(strstr(p,"っていったら")) return nameBefore("っていったら");
        return true;
    }
    char plain() {
        if((joins=take("音を鳴らして") || take("音をならして")) ||
           take("音を鳴らす") || take("音")) return 'B';
        if((joins=take("確認を待って")) ||
           take("確認を待つ") || take("確認待ち")) return 'W';
        if((joins=take("数えて") || take("カウントして")) ||
           take("数える") || take("カウントする")) return 'C';
        return 0;
    }
    bool notice() {
        if((joins=take("知らせて") || take("教えて"))) return true;
        if(take("知らせる")) return true;
        if(!take("通知") && !take("お知らせ")) return false;
        joins=take("して");
        if(!joins) take("する");
        return true;
    }
    bool step() {
        joins=false;
        if(const char c=plain()) return draft.add(c);
        char phase=take("集中")?'F':take("休憩")?'R':0;
        unsigned n=number();
        if(!n) return false;
        char unit='T';
        bool interval=false;
        if(take("秒")) { unit='S'; interval=take("間"); }
        else if(take("分")) {
            if(take("半")) { unit='S'; n=n*60+30; }
            else interval=take("間");
        } else if(take("時間")) {
            n=n*60+(take("半")?30:0);
        } else return false;
        if(!phase) phase=take("集中")?'F':take("休憩")?'R':0;
        if(phase) {
            joins=take("して");
            if(!joins) take("する");
            return unit=='T' && draft.add(phase,n);
        }
        if(!draft.add(unit,n)) return false;
        if(take("後に") || take("あとに") || take("後")) {
            if(interval) return false;
            if(notice()) return true;
            if(const char c=plain()) return draft.add(c);
            return nameBefore("と") && notice();
        }
        if(take("タイマー") || take("のタイマー")) {
            joins=take("をセットして") || take("をかけて") || take("かけて") || take("を作って");
        } else {
            joins=take("計って") || take("測って") || take("はかって");
            if(!joins) take("計る");
        }
        return true;
    }
public:
    explicit Japanese(const char *s) : p(s) {}
    bool read(Steps &out) {
        spaces();
        if(!prefix()) return false;
        if(draft.trigger || draft.label[0]) comma();
        for(;;) {
            if(!step()) return false;
            if(!joins && (take("係を作って") || take("エージェントを作って") || take("Agentを作って"))) {
                take("ください") || take("下さい");
                take("。") || take(".") || take("！") || take("!");
                break;
            }
            const bool polite=joins && (take("ください") || take("下さい"));
            if(!*p || take("。") || take(".") || take("！") || take("!")) break;
            const bool separator=comma();
            const bool then=take("その後") || take("そのあと") || take("次に") || take("それから");
            if(then) comma();
            if(polite || (!joins && !separator && !then)) return false;
        }
        if(*p || !draft.count()) return false;
        out=draft;
        return true;
    }
};

static bool parse(const char *text,Steps &out) {
    out=Steps{};
    if(!text || !spoken::printableText(text,strnlen(text,spoken::textBytes+1))) return false;
    return Japanese(text).read(out);
}
}
