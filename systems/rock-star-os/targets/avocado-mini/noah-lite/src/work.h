#pragma once
#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include <time.h>
#include <initializer_list>

// Bounded local plan, independent of network and model runtime. Demand evidence
// is never a customer instruction. No money, application or settlement verb.
namespace work {
// One row of the venue table (R-mii-hardware-01, 15). The source is NOAH_VENUES
// in lib/noah-hands.ts; tests/noah-cardputer.test.mjs keeps these rows equal.
// A row has no place for a sending method: this device never applies.
enum Read : uint8_t { READ_NONE, READ_API, READ_PAGE, READ_MAIL };
// list is a path only. The host comes from destinations.h, the one way out.
struct Venue { const char *id; Read read; const char *list; };
static const Venue venues[]={{"coconala-requests",READ_PAGE,"/requests"}};
// The first venue this device can read: a public page in the one form work_board.h
// knows. Null means no contact. A venue missing from the rows is never read.
inline const Venue *readable(const Venue *rows,size_t n) {
    for(size_t i=0;i<n;i++) {
        const Venue &v=rows[i];
        if(v.id && v.list && v.read==READ_PAGE && !strcmp(v.id,"coconala-requests") && v.list[0]=='/' && v.list[1]!='/') return &v;
    }
    return nullptr;
}
enum Kind : uint8_t { NONE, COPY, SOCIAL, ARTICLE, SLIDES, SCRIPT, QA };
struct Service { const char *name; const char *label; unsigned price; };
static const Service offers[] = {
    {"-","-",0},{"copy","商品名",3500},{"social","投稿",3500},{"article","記事",3500},
    {"slides","資料",5000},{"script","台本",5000},{"qa","手順",5000}
};
inline unsigned balance(Kind k) {
    const unsigned price=offers[k].price;
    return price ? price-price*22/100-price/10-160-20*50 : 0;
}
struct Lead {
    uint32_t id=0, seen=0, ceiling=0;
    uint16_t count=0, days=0;
    Kind kind=NONE;
};
inline bool valid(const Lead &l) {
    return l.id && l.kind>=COPY && l.kind<=QA && l.days && l.days<=365 && l.seen>=1767225600u;
}
enum Stage : uint8_t { UNUSED, PLAN, BUILD, REVIEW, INVALID };
// A page is at most 24 half-width columns by 3 lines. Never split UTF-8.
inline size_t wrap(const char *s, size_t at, char out[3][80]) {
    for(unsigned y=0;y<3;y++){
        unsigned n=0,w=0;
        while(s[at]){
            unsigned char c=s[at];
            if(c=='\n'){++at;break;}
            unsigned width=c<128?1:2, bytes=c<128?1:c<224?2:c<240?3:4;
            if(w+width>24) break;
            for(unsigned i=0;i<bytes && s[at];i++) out[y][n++]=s[at++];
            w+=width;
        }
        out[y][n]=0;
    }
    return s[at]?at:0;
}
struct Row {
    Lead lead{};
    uint32_t seq=0;
    Stage stage=UNUSED;
    bool detached=false;
    char draft[352]{};
};
struct Book {
    static constexpr unsigned slots=8, market=6;
    Row rows[slots]{};
    uint32_t recent[64]{};
    uint32_t next=0,total=0,scans=0,checked=0,refreshAt=0;
    uint8_t cursor=0;
    bool enabled=false, network=false;
    // Consecutive unread boards. Occupies the former padding byte, so saved
    // records keep their size. A stray value from an older record is dropped.
    uint8_t failures=0;
    static constexpr uint32_t period=900, longest=6*3600; // candidate values
    static constexpr uint8_t steps=6;
    void mend() { if(failures>steps) failures=0; }
    // 15, 30, 60, 120, 240 minutes, then 6 hours. The first failure keeps 15.
    uint32_t wait() const {
        uint32_t seconds=period;
        for(uint8_t i=1;i<failures && seconds<longest;i++) seconds*=2;
        return seconds<longest?seconds:longest;
    }
    // Before contacting the site: null means go. An unset clock never reads,
    // and a time saved far ahead of a corrected clock does not block for long.
    const char *gate(uint32_t now) const {
        if(now<1767225600u) return "CLOCK";
        if(refreshAt>now && refreshAt-now<=period) return "CACHED";
        return nullptr;
    }
    // Only outcomes after contacting the site widen the interval. A missing
    // Wi-Fi or clock is local. Rows, checked and refreshAt stay as last read.
    // Returns whether the record changed.
    bool settle(const char *status) {
        if(!strcmp(status,"OK")) { const bool changed=failures; failures=0; return changed; }
        if(!unread(status) || failures>=steps) return false;
        ++failures;
        return true;
    }
    // Seconds until the next look. A local cause never reached the site, so it
    // does not wait out the widened interval. A moved clock cannot exceed 15 min.
    uint32_t rest(const char *status,uint32_t now) const {
        if(!strcmp(status,"CACHED")) {
            const uint32_t left=refreshAt>now?refreshAt-now:1;
            return left<period?left:period;
        }
        return blocked(status) && !unread(status)?period:wait();
    }
    static bool unread(const char *status) {
        for(auto s:{"TLS","CONNECT","HTTP","FORMAT","LENGTH","TIMEOUT"}) if(!strcmp(status,s)) return true;
        return false;
    }
    static bool blocked(const char *status) {
        for(auto s:{"RADIO","WIFI","CLOCK","SET WIFI","RAM","VENUE"}) if(!strcmp(status,s)) return true;
        return unread(status);
    }
    // The last list that was read, in Japan time. Three columns fit 24 cells.
    void lastRead(char *out,size_t cap) const {
        if(refreshAt<1767225600u) { snprintf(out,cap,"前の一覧はまだありません"); return; }
        const time_t at=time_t(refreshAt)-period+9*3600;
        tm t{};
        gmtime_r(&at,&t);
        snprintf(out,cap,"%d/%d %02d:%02d の一覧 %lu件",t.tm_mon+1,t.tm_mday,t.tm_hour,t.tm_min,(unsigned long)checked);
    }
    unsigned waiting() const {
        unsigned n=0;
        for(auto &r:rows) if(r.stage==PLAN || r.stage==BUILD) ++n;
        return n;
    }
    bool known(uint32_t id) const {
        for(auto old:recent) if(old==id) return true;
        for(unsigned i=0;i<market;i++) if(rows[i].lead.id==id) return true;
        return false;
    }
    // Only a rolling public history may be evicted. Two personal drafts have
    // dedicated slots, one per service. A new brief replaces only its own slot.
    bool add(const Lead &l) {
        if(!valid(l) || known(l.id) || next==UINT32_MAX) return false;
        int pos=-1;
        for(unsigned i=0;i<market;i++){
            if(!rows[i].seq){ pos=i; break; }
            if((rows[i].stage==REVIEW || rows[i].stage==INVALID) &&
                    (pos<0 || rows[i].seq<rows[pos].seq)) pos=i;
        }
        if(pos<0) return false;
        recent[cursor++%64]=l.id;
        rows[pos]=Row{};
        rows[pos].lead=l;
        rows[pos].seq=++next;
        rows[pos].stage=PLAN;
        return true;
    }
    bool brief(Kind k, const char *input) {
        if((k!=COPY && k!=SOCIAL) || next==UINT32_MAX || strlen(input)>100) return false;
        const char *p=strchr(input,'|');
        if(!p || p==input || p-input>36 || !p[1] || strlen(p+1)>63 || strchr(p+1,'|')) return false;
        for(auto c=input;*c;c++) if((unsigned char)*c<32 || *c==127) return false;
        Row &r=rows[market+(k==SOCIAL)];
        if(r.stage==PLAN || r.stage==BUILD) return false;
        if(!r.lead.id && r.stage==REVIEW && !strncmp(r.draft,input,strlen(input)) &&
           r.draft[strlen(input)]=='\n') return false;
        r=Row{};
        r.seq=++next; r.lead.kind=k; r.stage=PLAN;
        strcpy(r.draft,input);
        return true;
    }
    bool generate(Row &r) {
        const auto k=r.lead.kind;
        int n=-1;
        char *d=r.draft;
        size_t cap=sizeof r.draft;
        if(!r.lead.id) {
            char item[101];
            if(strlen(d)>=sizeof item) return false;
            strcpy(item,d);
            char *sep=strchr(item,'|');
            if(!sep) return false;
            *sep++=0;
            size_t start=strlen(d);
            cap-=start;
            if(k==COPY) n=snprintf(d+start,cap,"\n名前案「マイ%s」「日々の%s」\nコピー「%s。」",item,item,sep);
            if(k==SOCIAL) n=snprintf(d+start,cap,"\n【PR】%s。%s。\n写真案：全体と特徴がわかる寄りの縦写真。",item,sep);
        } else {
            // Portfolio samples. Never personalized with a listing or sent.
            switch(k) {
                case COPY: n=snprintf(d,cap,"文具の作例：朝の方眼／ひらくノート。コピー「片手でひらく、通勤の方眼ノート。」商標は未確認。"); break;
                case SOCIAL: n=snprintf(d,cap,"【PR】ボタンひとつで集中タイマーを開始。青い小型端末です。写真案：指先とボタンを縦位置で。"); break;
                case ARTICLE: n=snprintf(d,cap,"記事案「雨の日の自転車通勤」荷物をどう守る？ ①ぬれやすい場所 ②袋の選び方 ③出発前の確認。"); break;
                case SLIDES: n=snprintf(d,cap,"図書館の予約案内：①待ち時間の悩み ②検索 ③予約 ④受取 ⑤試行の提案。冒頭「本を探す前に、スマホで予約。」"); break;
                case SCRIPT: n=snprintf(d,cap,"パン屋の30秒台本：0秒 焼き上がり「朝の一枚」→3秒 生地をこねる手→15秒 窯を開く→25秒 棚に並べて店名。"); break;
                case QA: n=snprintf(d,cap,"建設にコイン3枚必要なゲームの手順：所持3枚で建設→残0枚。所持2枚で建設→建設不可、残2枚。各回初期状態から確認。"); break;
                default: return false;
            }
        }
        if(n<=0 || size_t(n)>=cap) return false;
        if(r.lead.id) {
            const auto &l=r.lead;
            const bool skip=l.count>10 || offers[k].price>l.ceiling;
            const size_t len=strlen(d);
            n=snprintf(d+len,cap-len,"\n#%lu 残%u日 応募%u件。%s",
                (unsigned long)l.id,l.days,l.count,skip?"見送り":"利用条件・範囲・納期を確認");
            if(n<=0 || size_t(n)>=cap-len) return false;
        }
        return true;
    }
    // One bounded transition per second. Idle time is never counted as work.
    bool step(bool away) {
        if(!enabled) return false;
        Row *pick=nullptr;
        for(auto &r:rows) if((r.stage==PLAN || r.stage==BUILD) && (!pick || r.seq<pick->seq)) pick=&r;
        if(!pick) return false;
        auto &r=*pick;
        if(r.stage==PLAN) { r.stage=BUILD; return true; }
        bool ok=generate(r);
        r.stage=ok?REVIEW:INVALID;
        r.detached=away;
        if(ok && total<UINT32_MAX) ++total;
        return true;
    }
    bool sane() const {
        for(unsigned i=0;i<slots;i++) {
            auto &r=rows[i];
            if(!r.seq) continue;
            if(r.seq>next || r.stage<PLAN || r.stage>INVALID || !memchr(r.draft,0,sizeof r.draft) ||
               (i<market ? !valid(r.lead) : (r.lead.id || r.lead.kind!=(i==market?COPY:SOCIAL)))) return false;
        }
        return true;
    }
};
} // namespace work
