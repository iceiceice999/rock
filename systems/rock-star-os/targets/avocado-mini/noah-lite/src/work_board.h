#pragma once
#include "work.h"
#include "destinations.h"
#include <initializer_list>

// Fixed, read-only public board. A token can span any number of TLS records.
// Retain only numeric identifiers, time, counts, a price ceiling and a role.
namespace work {
inline Kind match(const char *s) {
    if(strstr(s,"声優") || strstr(s,"アフレコ") || strstr(s,"ナレーター") || strstr(s,"台本支給") || strstr(s,"台本完備")) return NONE;
    if(strstr(s,"ネーミング") || strstr(s,"キャッチコピー") || strstr(s,"商品説明文")) return COPY;
    if(strstr(s,"PR投稿") || strstr(s,"Instagram投稿") || strstr(s,"SNS投稿文") || strstr(s,"インスタ投稿")) return SOCIAL;
    if(strstr(s,"SEO記事") || strstr(s,"記事執筆") || strstr(s,"コラム執筆") || strstr(s,"記事作成")) return ARTICLE;
    if(strstr(s,"提案資料") || strstr(s,"営業資料") || strstr(s,"スライド作成")) return SLIDES;
    if(strstr(s,"台本") || strstr(s,"動画構成") || strstr(s,"動画の構成")) return SCRIPT;
    if(strstr(s,"テスト仕様書") || strstr(s,"プレイテスト") || strstr(s,"テスト項目")) return QA;
    return NONE;
}
inline bool disallowed(const char *s) {
    static const char *deny[]={"禁止","使用不可","利用不可","AI不可","ＡＩ不可","AI利用NG","AI使用NG",
        "AIお断り","なりすまし","本人確認書類","代理購入","口コミ投稿","秘密保持","アカウント貸","外部連絡","社外秘","成人向け","有資格者"};
    for(auto term:deny) if(strstr(s,term)) return true;
    return false;
}
inline uint32_t numeric(const char *s, uint32_t maxVal) {
    if(!*s) return UINT32_MAX;
    uint32_t n=0;
    for(;*s;s++){
        if(*s<'0'||*s>'9'||n>(maxVal-uint32_t(*s-'0'))/10) return UINT32_MAX;
        n=n*10+(*s-'0');
    }
    return n;
}
inline uint32_t budget(const char *s) {
    for(auto delimiter:{"〜","～","~"}) {
        const char *p=strstr(s,delimiter);
        if(p) {s=p+strlen(delimiter);break;}
    }
    unsigned n=0;
    while((*s>='0' && *s<='9') || *s==','){
        if(n>1000000) return 0;
        if(*s!=',') n=n*10+(*s-'0');
        s++;
    }
    uint32_t mult=1;
    if(!strncmp(s,"万",3)) {mult=10000;s+=3;}
    else if(!strncmp(s,"千",3)){mult=1000;s+=3;}
    if(!n || n>10000000/mult) return 0;
    if(!strcmp(s,"円未満")) return n*mult-1;
    return !strcmp(s,"円") ? n*mult : 0;
}

struct Batch {
    Lead found[40]{};
    unsigned read=0, used=0;
    // Which parts of a card were recognised at least once on this page.
    enum Part : uint8_t { ID=1, PRICE=2, COUNTED=4, REMAINING=8, ALL=15 };
    uint8_t parts=0;
    const char *status="WAIT";
};
struct Parser {
    enum Field { SKIP,TITLE,PRICE,COUNT,DAYS };
    Batch &out;
    uint32_t now;
    explicit Parser(Batch &b,uint32_t t):out(b),now(t){}
    Lead l{};
    bool card=false,inTag=false,refuse=false,opened=false,overflow=false;
    Field field=SKIP;
    char tag[384]{},text[768]{};
    size_t tn=0,n=0;
    void onText() {
        if(!card || !n) return;
        text[n]=0;
        if(disallowed(text)) refuse=true;
        if(field==TITLE) {l.kind=match(text);field=SKIP;}
        if(field==COUNT){
            auto c=numeric(text,65535);
            if(c>65535) refuse=true; else {l.count=c;out.parts|=Batch::COUNTED;}
            field=SKIP;
        }
        if(field==DAYS) {
            if(!strcmp(text,"あと")) opened=true;
            else if(opened) {
                auto days=numeric(text,365);
                if(days<=365) out.parts|=Batch::REMAINING;
                if(days && days<=365 && !refuse && l.ceiling && l.kind && l.id && out.used<40) {
                    l.days=days;
                    l.seen=now;
                    out.found[out.used++]=l;
                }
                card=false;
            }
        }
    }
    void onTag() {
        if(overflow) {if(field!=SKIP) refuse=true; return;}
        tag[tn]=0;
        if(strstr(tag,"class=\"c-searchItem c-searchItem-bordered\"")) {
            l=Lead{}; field=SKIP; opened=refuse=false; card=true;
            out.read++; return;
        }
        if(!card) return;
        if(strstr(tag,"c-itemInfo_title")) field=TITLE;
        else if(field==TITLE && !strncmp(tag,"a ",2)){
            const char *href=strstr(tag,"href=\"");
            if(!href) {refuse=true;return;}
            href+=6;
            href=destinations::pathOf(destinations::Work::Requests,href);
            if(strncmp(href,"/requests/",10)) {refuse=true;return;}
            href+=10;
            const char *end=strchr(href,'"');
            if(!end || end-href>9) {refuse=true;return;}
            char id[10]{};
            memcpy(id,href,end-href);
            l.id=numeric(id,999999999);
            if(l.id==UINT32_MAX) refuse=true;
            else out.parts|=Batch::ID;
        }
        else if(strstr(tag,"c-itemTileContent_inner-budget")) {field=PRICE;n=0;}
        else if(strstr(tag,"c-itemTile_tile-proposalCount") && field==PRICE) {
            text[n]=0; l.ceiling=budget(text); field=SKIP; n=0;
            if(l.ceiling) out.parts|=Batch::PRICE;
        }
        else if(strstr(tag,"c-itemTileLine_emphasis-proposalCount")) field=COUNT;
        else if(strstr(tag,"c-itemTileLine_remainingDays")) field=DAYS;
    }
    void feed(const char *buf, size_t size) {
        for(size_t i=0;i<size;++i) {
            char c=buf[i];
            if(inTag){
                if(c=='>') {onTag(); inTag=false;}
                else if(tn+1<sizeof tag) tag[tn++]=c;
                else overflow=true;
            } else if(c=='<'){
                if(field!=PRICE) {onText();n=0;}
                inTag=true; overflow=false; tn=0;
            } else if(card && (unsigned char)c>32) {
                if(n+1<sizeof text) text[n++]=c;
                else if(field!=SKIP) refuse=true;
            }
        }
    }
};
// A page is usable only when it arrived whole and every part was recognised.
// Otherwise a renamed class would look like an empty or uncontested board.
inline const char *verdict(const Batch &b,int remaining) {
    if(remaining>0) return "TIMEOUT";
    return b.read && b.read<=200 && b.parts==Batch::ALL ? "OK":"FORMAT";
}
}
