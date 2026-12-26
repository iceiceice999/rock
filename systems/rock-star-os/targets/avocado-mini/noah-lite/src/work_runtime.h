#pragma once
#include "work_plan.h"
#include "work_ca.h"
#include "destinations.h"

namespace desk {
using namespace work;
static Book &book=storage.workState.book;
static bool shown, fetching;
static std::atomic<bool> cancel{false};
static QueueHandle_t replies;
static const char *status="WAIT";
static uint32_t nextScan=12000, lastStep;
static int page=-1;
static unsigned scenario;
static Lead review{};
static const unsigned sizes[]={0,10,8,1};
static size_t offset=0,cont=0;
static bool reading=false;
static Kind editing=NONE;
static char input[102];
static bool feature=false;
static bool held,leave;
static void afterBoot() {
    shown=healthy && book.enabled;
    if(!book.network) status="LOCAL";
    book.mend();
    // The failure count survives a restart. Look once after 15 minutes: waiting
    // the full interval would never read on a device switched off sooner.
    if(book.failures) nextScan=Book::period*1000;
}
static bool stale(){return book.enabled && book.network && !fetching && (book.failures || Book::blocked(status));}


static bool visible(){return shown;}
static bool persist(){
    panel::dirty=true;
    if(!healthy || !storage.saveBook(job)){healthy=false; status="STORE"; return false;}
    return true;
}
static const char *fetch(Batch &b) {
    const Venue *venue=readable(venues,sizeof venues/sizeof *venues);
    if(!venue) return "VENUE";
    WiFi.persistent(false);
    if(!WiFi.mode(WIFI_STA)) return "RADIO";
    WiFi.begin(inbox::prefs.current.ssid,inbox::prefs.current.pass);
    for(int i=0;i<100 && !cancel && WiFi.status()!=WL_CONNECTED;i++) delay(250);
    if(cancel) return "STOP";
    if(WiFi.status()!=WL_CONNECTED) return "WIFI";
    configTime(0,0,destinations::timeServer(0),destinations::timeServer(1));
    for(int i=0;i<48 && !cancel && time(nullptr)<1767225600;i++) delay(250);
    if(cancel) return "STOP";
    const uint32_t now=time(nullptr);
    // A power cycle must not turn into an unbounded marketplace polling loop.
    if(const char *hold=book.gate(now)) return hold;
    WiFiClientSecure client;
    client.setCACert(workCa);
    client.setHandshakeTimeout(12);
    HTTPClient http;
    http.useHTTP10(true);
    http.setTimeout(10000);
    http.setUserAgent("Noah-ReadOnly/1.0");
    if(!destinations::open(http,client,destinations::Work::Requests,String(venue->list))) return "TLS";
    http.addHeader("Accept","text/html");
    const char *headers[]={"Content-Type"};
    http.collectHeaders(headers,1);
    const int code=http.GET();
    if(code<=0) return "CONNECT";
    if(code!=200) return "HTTP";
    if(!http.header("Content-Type").startsWith("text/html")) return "FORMAT";
    int remaining=http.getSize();
    if(remaining<=0 || remaining>3000000) return "LENGTH";
    Parser parser(b,now);
    uint8_t buf[1024];
    uint32_t start=millis(),received=start;
    while(remaining>0) {
        if(cancel) return "STOP";
        if(millis()-received>12000 || millis()-start>95000) return "TIMEOUT";
        int n=client.read(buf,min(remaining,int(sizeof buf)));
        if(n<=0){delay(2);continue;}
        remaining-=n; received=millis();
        parser.feed(reinterpret_cast<char*>(buf),n);
        delay(1);
    }
    return verdict(b,remaining);
}
static void worker(void*) {
    Batch b;
    b.status=fetch(b);
    WiFi.disconnect(true,false);
    xQueueSend(replies,&b,0);
    vTaskDelete(nullptr);
}
static void configure(bool run,bool radio) {
    if(!healthy) return;
    if(fetching && (!run || !radio)) cancel=true;
    bool changed=run!=book.enabled || radio!=book.network;
    book.enabled=run;book.network=radio;
    if(!fetching) status=!run?"PAUSE":radio?"WAIT":"LOCAL";
    if(changed) persist();
    panel::dirty=true;
}
static bool canStart() {
    return !inbox::busy && !resident::isolating && !resident::running() &&
           panel::mode==panel::HOME && !panel::hold.down &&
           !panel::local.test && !waveEnabled() && !sensing::active() && !direct::active;
}
static void start() {
    if(!replies) replies=xQueueCreate(1,sizeof(Batch));
    nextScan=millis()+900000;
    if(!inbox::enabled || !inbox::prefs.current.ssid[0]) status="SET WIFI";
    else if(!replies) status="RAM";
    else {
        cancel=false;
        fetching=inbox::busy=true; status="SYNC";
        if(xTaskCreate(worker,"work",16384,nullptr,1,nullptr)!=pdPASS) {
            fetching=inbox::busy=false; status="RAM";
        }
    }
    panel::dirty=true;
}
static void tick(){
    static Batch b;
    if(fetching && xQueueReceive(replies,&b,0)){
        fetching=inbox::busy=false;
        status=cancel?"STOP":b.status;
        if(book.settle(status) && strcmp(status,"OK")) persist();
        nextScan=millis()+book.rest(status,time(nullptr))*1000;
        if(!strcmp(status,"OK") && healthy && book.enabled && book.network) {
            // Shortlist the affordable, less contended partial offers first.
            for(unsigned pass=0;pass<2;pass++) for(unsigned i=0;i<b.used;i++) {
                const auto &l=b.found[i];
                if(l.id!=review.id && unsigned(l.count>10 || offers[l.kind].price>l.ceiling)==pass) book.add(l);
            }
            reading=false;
            if(book.scans<UINT32_MAX) ++book.scans;
            book.checked=b.read;
            book.refreshAt=time(nullptr)+Book::period;
            persist();
        }
        panel::dirty=true;
    }
    // Once due, stay due: a pause over 24 days must not wrap into a long wait.
    if(!fetching && int32_t(millis()-nextScan)>0) nextScan=millis();
    if(!healthy || !book.enabled) return;
    if(millis()-lastStep>=1000) {
        lastStep=millis();
        if(book.step(!mini::active && millis()-resident::frameAt>=1500)) {
            panel::dirty=true;
            if(!book.waiting()) persist();
        }
    }
    if(book.network && !fetching && !book.waiting() && int32_t(millis()-nextScan)>=0 && canStart()) start();
}
static const char *phase(const Row &r) {
    if(r.stage!=REVIEW) return r.stage==INVALID?"ERROR":"BUILD";
    if(!r.lead.id) return "DRAFT";
    if(r.lead.count>10 || offers[r.lead.kind].price>r.lead.ceiling) return "SKIP";
    return "CHECK";
}
static void state(){
    Serial.printf("WORK STATE %u %u %u %s %lu %lu %lu %lu %u %u UNVERIFIED\n",
        unsigned(healthy),unsigned(book.enabled),unsigned(book.network),fetching?"SYNC":status,
        (unsigned long)book.scans,(unsigned long)book.checked,(unsigned long)book.next,(unsigned long)book.total,
        book.waiting(),unsigned(WiFi.getMode()!=WIFI_OFF));
}
static bool receive(char *line) {
    if(strncmp(line,"WORK ",5)) return false;
    char *s=line+5;
    if(!strcmp(s,"STATE")) { state(); return true; }
    if(!healthy || panel::mode!=panel::HOME || resident::isolating) {Serial.println("WORK BUSY");return true;}
    if(ownerTrial && !strncmp(s,"PLAN ",5)) {
        const auto q=plan(numeric(s+5,10));
        if(!q.units){Serial.println("WORK REJECT");return true;}
        Serial.printf("WORK PLAN %lu %u %u %u %u %u UNVERIFIED\n",(unsigned long)goalYen,
            q.units,q.price,q.margin,q.orders,q.proposals);
        return true;
    }
    if(!strncmp(s,"LEAD ",5)) {
        Lead incoming{};
        bool development=false;
        if(!book.enabled || !parseLead(s+5,incoming,development)) {
            Serial.println("WORK REJECT");return true;
        }
        if(fetching || book.waiting()){Serial.println("WORK BUSY");return true;}
        if(review.id==incoming.id || book.known(incoming.id)) {
            Serial.printf("WORK KNOWN %lu\n",(unsigned long)incoming.id);return true;
        }
        if(development) {
            review=incoming;
            scenario=4;
        } else {
            if(!book.add(incoming) || !persist()){Serial.println("WORK REJECT");return true;}
            scenario=0;
        }
        shown=true; page=-1; reading=false; panel::dirty=true;
        Serial.printf("WORK RECEIVED %lu %s\n",(unsigned long)incoming.id,
            (incoming.count>10 || (!development && offers[incoming.kind].price>incoming.ceiling))?"SKIP":development?"REVIEW":"BUILD");
        return true;
    }
    if(!strcmp(s,"ON")) configure(true,true);
    else if(!strcmp(s,"OFF")) configure(false,book.network);
    else if(!strcmp(s,"LOCAL")) configure(true,false);
    else if(!strcmp(s,"SHOW")) {shown=true;page=-1;scenario=0;reading=false;panel::dirty=true;}
    else if(!strcmp(s,"HOME")) {shown=false;panel::dirty=true;}
    else if(!strcmp(s,"LIST")){
        for(unsigned i=0;i<Book::slots;i++){
            const Row &r=book.rows[i];
            if(!r.seq) continue;
            const Lead &l=r.lead;
            auto &o=offers[l.kind];
            Serial.printf("WORK ROW %u %lu %lu %s %s %lu %u %u %lu %u %u %u\n",i,(unsigned long)r.seq,
                (unsigned long)l.id,o.name,phase(r),(unsigned long)l.ceiling,l.count,l.days,(unsigned long)l.seen,
                o.price,balance(l.kind),unsigned(r.detached));
        }
        Serial.println("WORK END");return true;
    } else if(!strncmp(s,"GET ",4) && strlen(s)==5 && s[4]>='0' && s[4]<'0'+Book::slots){
        const auto &r=book.rows[s[4]-'0'];
        if(r.stage!=REVIEW){Serial.println("WORK EMPTY");return true;}
        Serial.printf("WORK TEXT %lu ",(unsigned long)r.seq);
        for(const char *p=r.draft;*p;p++) Serial.printf("%02x",(unsigned char)*p);
        Serial.println();return true;
    } else if(!strncmp(s,"COPY ",5) || !strncmp(s,"POST ",5)) {
        if(!book.brief(*s=='C'?COPY:SOCIAL,s+5)){Serial.println("WORK REJECT");return true;}
        persist();
    } else {Serial.println("WORK REJECT");return true;}
    state();return true;
}

static void entry(){
    auto &kbd=M5Cardputer.Keyboard;
    auto &keys=kbd.keysState();
    if(!kbd.isPressed()) {
        held=false;
        if(leave){
            leave=false;
            explicit_bzero(input,sizeof input);
            panel::muteHold=true;
            panel::change(panel::HOME);
        }
        return;
    }
    if(held || leave) return;
    held=true;
    size_t n=strlen(input);
    if(keys.del){
        if(!n) leave=true;
        else {if(input[n-1]=='|') feature=false; input[n-1]=0;}
    } else if(keys.enter) {
        if(n && !feature){input[n]='|';input[n+1]=0;feature=true;}
        else if(n && input[n-1]!='|') {
            page=Book::market+(editing==SOCIAL);
            if(book.brief(editing,input)) persist();
            reading=false;
            leave=true;
        }
    } else if(keys.word.size()==1 || keys.space){
        char c=keys.space?' ':keys.word[0];
        size_t pos=feature?strlen(strchr(input,'|')+1):n;
        if(c>=32 && c<127 && c!='|' && pos<(feature?63u:36u) && (pos || c!=' ')) {
            input[n]=c;
            input[n+1]=0;
        }
    }
    panel::dirty=true;
}
static void keys(){
    if(panel::mode==panel::ENTRY){entry();return;}
    static uint32_t last;
    const char *buttons="rsnojkl";
    uint32_t mask=0;
    for(unsigned i=0;buttons[i];i++) if(M5Cardputer.Keyboard.isKeyPressed(buttons[i])) mask|=1u<<i;
    auto press=mask & ~last; last=mask;
    if(!healthy || panel::mode!=panel::HOME || !press || panel::wasDown ||
       panel::local.test || mask!=press || M5Cardputer.Keyboard.isPressed()!=1) return;
    if(press==1) {shown=!shown;page=-1;scenario=0;reading=false;}
    else if(!shown) return;
    else if(press==2) configure(!book.enabled,book.network);
    else if(press==4) {
        reading=false; scenario=0;
        while(++page<int(Book::slots) && !book.rows[page].seq) {}
        if(page>=int(Book::slots)) page=-1;
    } else if(press==8) configure(book.enabled,!book.network);
    else if(press==16 && page<0) scenario=nextScenario(scenario,review.id);
    else if(press==16 && page>=0 && book.rows[page].stage==REVIEW) {
        if(reading && !cont) reading=false;
        else {offset=reading?cont:0; reading=true;}
    } else if((press==32 || press==64) && !waveEnabled() && !inbox::busy) {
        editing=press==32?COPY:SOCIAL;
        held=true;
        leave=feature=false;
        input[0]=0;
        panel::change(panel::ENTRY);
    }
    panel::dirty=true;
}
static void paint(){
    char line[80];
    if(panel::mode==panel::ENTRY) {
        panel::label(8,31,feature?"特徴 / Feature":editing==COPY?"商品名案 / Item":"PR 投稿 / Item");
        const char *part=feature?strchr(input,'|')+1:input;
        panel::label(8,52,strlen(part)>24?part+strlen(part)-24:part);
        panel::label(8,73,"英数字・同種の前稿更新");
    } else if(page<0 && scenario==4) {
        snprintf(line,sizeof line,"開発 #%lu  %s",(unsigned long)review.id,review.count>10?"SKIP":"確認");
        panel::label(8,31,line);
        snprintf(line,sizeof line,"上限 %lu円",(unsigned long)review.ceiling);
        panel::label(8,52,line);
        snprintf(line,sizeof line,"取得時 %u人 残%u日",review.count,review.days);
        panel::label(8,73,line);
    } else if(ownerTrial && page<0 && scenario) {
        const auto q=plan(sizes[scenario]);
        snprintf(line,sizeof line,"仮 %u点 %u円/件",q.units,q.price);
        panel::label(8,31,line);
        snprintf(line,sizeof line,"差引 %u円 x %u件",q.margin,q.orders);
        panel::label(8,52,line);
        snprintf(line,sizeof line,"受注率10%% %u提案",q.proposals);
        panel::label(8,73,line,q.proposals>31*30?panel::orange:panel::ink);
    } else if(page<0) {
        snprintf(line,sizeof line,"%s  %s  O %s",!healthy?"ERROR":book.enabled?"RUN":"PAUSE",
                 fetching?"SYNC":status,book.network?"WiFi":"LOCAL");
        const bool old=healthy && stale();
        if(old) snprintf(line,sizeof line,"今は読めません %s",Book::blocked(status)?status:"");
        panel::label(8,31,line,book.enabled && !old?panel::green:panel::orange);
        if(old) book.lastRead(line,sizeof line);
        else snprintf(line,sizeof line,"読%lu  作成%lu  待%u",(unsigned long)book.checked,(unsigned long)book.total,book.waiting());
        panel::label(8,52,line);
#ifdef NOAH_OWNER_PROTOTYPE
        panel::label(8,73,"月目標70万円 入金未照合");
#else
        panel::label(8,73,"入金未照合");
#endif
    } else {
        auto &r=book.rows[page];
        if(reading && r.stage==REVIEW && offset<strlen(r.draft)){
            char rows[3][80];
            cont=wrap(r.draft,offset,rows);
            for(unsigned i=0;i<3;i++) panel::label(8,31+21*i,rows[i]);
            return;
        }
        auto &o=offers[r.lead.kind];
        snprintf(line,sizeof line,"%s #%lu %s",o.label,(unsigned long)(r.lead.id?r.lead.id:r.seq),phase(r));
        panel::label(8,31,line);
        snprintf(line,sizeof line,"仮 %u円  差引 %u円",o.price,balance(r.lead.kind));
        panel::label(8,52,line);
        panel::label(8,73,r.lead.id?"作例のみ・詳細未確認":"本人用の下書き");
    }
}
}
