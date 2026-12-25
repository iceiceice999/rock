#pragma once
#include "pool_ca.h"
#include "destinations.h"

// One foreground choice, one background HTTPS transaction sequence. No persisted secrets.
namespace direct {
static const char *path="/api/noah/shared-compute/pool";
static const char *kind="public-text-signature-v1";
static const char *hash="76c43c53fbc151b317296707275a22858b98d9fbfd8ede4937f5ce6e8ce776a7";
static char key[54],device[37],token[37],request[37];
static std::atomic<bool> cancel{false};
static bool active;
static QueueHandle_t results;
struct Report { char text[40]; int code; bool wifi, clock, self; };
static Report last{};
static bool uuid(const char *v) {
    if(strlen(v)!=36 || v[14]!='4' || !strchr("89ab",v[19])) return false;
    for(int i=0;i<36;i++)
        if(i==8||i==13||i==18||i==23 ? v[i]!='-' : !strchr("0123456789abcdef",v[i])) return false;
    return true;
}
static bool hex32(const char *v) {
    return strlen(v)==32 && strspn(v,"0123456789abcdef")==32;
}
static bool calculate(const char *p,share::Signature &sig) {
    sig.begin();
    while(*p) {
        uint32_t c=uint8_t(*p++);
        if(c>=128) {
            int n=c<194?-1:c<224?1:c<240?2:c<=244?3:-1;
            if(n<0) return false;
            c&=127>>(n+1);
            for(int i=0;i<n;i++) {
                if((*p&192)!=128) return false;
                c=(c<<6)|(uint8_t(*p++)&63);
            }
            if((n==2 && c<2048)||(n==3 && c<65536)||c>0x10ffff||(c>=0xd800 && c<=0xdfff)) return false;
        }
        if(c>=65536) {
            c-=65536;
            sig.feed(0xd800+(c>>10)); c=0xdc00+(c&1023);
        }
        sig.feed(c);
        if(sig.units>8192) return false;
    }
    if(sig.used<5) sig.hashWindow();
    return sig.units>0;
}
static bool call(Report &r,JsonDocument &out,String body="",String scope="",String query="") {
    WiFiClientSecure tls;
    tls.setCACert(poolCa);
    tls.setHandshakeTimeout(10);
    HTTPClient http;
    http.useHTTP10(true);
    http.setTimeout(9000);
    if(!destinations::open(http,tls,destinations::Work::Noah,String(path)+query,body.length()>0)) return false;
    if(*key) {
        http.addHeader("Authorization",String("Bearer ")+key);
        if(scope.length()) {
            http.addHeader("Origin",destinations::origin<String>(destinations::Work::Noah));
            http.addHeader("X-Rock-Owner-Scope",scope);
        }
    }
    r.code=0;
    if(body.length()) {
        http.addHeader("Content-Type","application/json");
        r.code=http.POST(body);
    } else r.code=http.GET();
    if(r.code!=200) return false;
    out.clear();
    return !deserializeJson(out,http.getStream(),DeserializationOption::NestingLimit(9));
}
static String failure(const Report &r) {
    if(r.code==401) return "AUTH 401";
    if(r.code==200) return "JSON LIMIT";
    return "HTTP "+String(r.code);
}
static String ask(Report &r) {
    DynamicJsonDocument data(12288);
    String query=String("?requestId=")+request;
    if(!call(r,data,"","",query)) return failure(r);
    String scope=data["ownerScope"]|"";
    if(!data["open"] || data["jobConsentVersion"]!="pool-requester-v1" ||
       !scope.startsWith("owner-v1:") || scope.length()!=73 ||
       strspn(scope.c_str()+9,"0123456789abcdef")!=64 || !data["jobs"].is<JsonArray>()) return "CLOSED";
    if(!data["jobs"].size()) {
        if(!data["accepting"] || cancel) return "STOP";
        String body=String("{\"action\":\"submit\",\"requestId\":\"")+request+
            "\",\"workload\":\"public-text-signature-v1\",\"consentVersion\":\"pool-requester-v1\","
            "\"acceptThirdParty\":true,\"lots\":[{\"docs\":[\"";
        for(int i=0;i<300;i++) body+="ocean blue ";
        body+="\",\"";
        for(int i=0;i<300;i++) body+="ocean blue ";
        body+="sea\"]}]}";
        if(body.length()<6600 || !body.endsWith("]}]}")) return "RAM";
        if(!call(r,data,body,scope)) return failure(r);
    }
    for(int i=0;i<8 && !cancel;i++) {
        delay(2500);
        if(!call(r,data,"","",query)) return failure(r);
        JsonObject j=data["jobs"][0], v=data["results"][0];
        if(data["ownerScope"]!=scope || j["requestId"]!=request || j["workload"]!=kind) return "MISMATCH";
        if(j["status"]=="open") continue;
        if(j["status"]!="done" || v["status"]!="verified" || v["verifiedBy"]!="quorum" ||
           !strlen(v["receiptId"]|"") || v["result"]["signatures"].size()!=2) return "UNVERIFIED";
        return "DONE pairs "+String(v["result"]["pairs"].size());
    }
    return "PENDING";
}
static String envelope(const char *action) {
    return String("{\"deviceId\":\"")+device+"\",\"deviceToken\":\""+token+"\",\"action\":\""+action+"\"";
}
static String solve(JsonArray docs) {
    if(!docs.size() || docs.size()>24) return "";
    std::unique_ptr<uint32_t[]> values(new(std::nothrow) uint32_t[docs.size()*64]);
    if(!values) return "";
    String out;
    if(!out.reserve(256+docs.size()*516+docs.size()*docs.size()*7)) return "";
    out="{\"signatures\":[";
    unsigned i=0,total=0;
    for(JsonVariant v:docs) {
        share::Signature s;
        const char *p=v|"";
        if(cancel || strlen(p)!=v.as<JsonString>().size() || !calculate(p,s) || (total+=s.units)>16384) return "";
        if(i) out+=',';
        out+='"';
        for(auto x:s.low) {
            char hex[9]; snprintf(hex,sizeof hex,"%08x",unsigned(x));
            out+=hex; values[i++]=x;
        }
        out+='"'; delay(1);
    }
    out+="],\"pairs\":[";
    bool first=true;
    for(int score=64;score>=32;score--) {
        for(int a=0;a<int(docs.size());a++) for(int b=a+1;b<int(docs.size());b++) {
            int same=0;
            for(int k=0;k<64;k++) same+=values[a*64+k]==values[b*64+k];
            if(same!=score) continue;
            char pair[24]; snprintf(pair,sizeof pair,"%s[%d,%d,%d]",first?"":",",a,b,score);
            first=false; out+=pair;
        }
    }
    return out+"]}";
}
static String offer(Report &r) {
    DynamicJsonDocument d(24576);
    uint32_t start=millis();
    if(!call(r,d,envelope("claim")+",\"max\":1,\"workloads\":[\"public-text-signature-v1\"]}")) return failure(r);
    if(!d["leases"].is<JsonArray>()) return "INVALID";
    if(!d["leases"].size()) return "NO JOB";
    JsonObject l=d["leases"][0];
    const char *run=l["runId"]|"", *id=l["leaseId"]|"";
    if(!hex32(run)||!hex32(id)) return "INVALID";
    String ids=String(",\"runId\":\"")+run+"\",\"leaseId\":\""+id+"\"";
    int64_t budget=l["expiresAt"].as<int64_t>()-d["now"].as<int64_t>()-2500;
    String result;
    if(!cancel && l["workload"]==kind && l["artifactSha256"]==hash && budget>0)
        result=solve(l["input"]["docs"].as<JsonArray>());
    unsigned ms=millis()-start;
    if(cancel || !result.length() || ms>=budget || ms>=10000 || ms>=l["lotMs"].as<unsigned>()) {
        if(!call(r,d,envelope("release")+ids+"}")) return failure(r);
        return "RELEASED";
    }
    String body=envelope("complete")+ids+",\"elapsedMs\":"+String(ms)+",\"result\":"+result+"}";
    if(!call(r,d,body)) return failure(r);
    return d["state"]=="accepted"?"ACCEPTED":d["state"]=="returned"?"RETURNED":"NOT ACCEPTED";
}

static String session(Report &r) {
    share::Signature s;
    r.self=calculate("Hello 海🌊",s) && s.low[0]==0x0d43455d && s.low[63]==0x4a6e4264;
    if(!r.self) return "SELF ERROR";
    WiFi.persistent(false);
    if(!WiFi.mode(WIFI_STA)) return "RADIO";
    inbox::station.store(0);
    auto listener=WiFi.onEvent(inbox::stationEvent);
    WiFi.begin(inbox::prefs.current.ssid,inbox::prefs.current.pass);
    for(int i=0;i<100 && !cancel && WiFi.status()!=WL_CONNECTED;i++) delay(250);
    WiFi.removeEvent(listener);
    if(cancel) return "STOP";
    if(WiFi.status()!=WL_CONNECTED) return "WIFI "+String(inbox::station.load());
    r.wifi=true;
    configTime(0,0,destinations::timeServer(0),destinations::timeServer(1));
    for(int i=0;i<48 && !cancel && time(nullptr)<1767225600;i++) delay(250);
    if(time(nullptr)<1767225600) return "CLOCK";
    r.clock=true;
    if(cancel) return "STOP";
    if(*key) return ask(r);
    if(*token) return offer(r);
    StaticJsonDocument<640> doc;
    if(!call(r,doc,"","","?view=summary")) return failure(r);
    return doc["open"]?"OPEN":"CLOSED";
}
static void worker(void*) {
    Report r{};
    session(r).toCharArray(r.text,sizeof r.text);
    WiFi.disconnect(true,false);
    xQueueSend(results,&r,0);
    vTaskDelete(nullptr);
}
static void clear() {
    explicit_bzero(key,sizeof key);
    explicit_bzero(token,sizeof token);
    *device=*request=0;
}
static bool start() {
    if(!results) results=xQueueCreate(1,sizeof(Report));
    if(!results || !share::available() || resident::isolating || !inbox::enabled || !inbox::prefs.current.ssid[0]) return false;
    cancel=false; active=inbox::busy=true;
    if(xTaskCreate(worker,"direct",14336,nullptr,1,nullptr)!=pdPASS) {
        active=inbox::busy=false;
        return false;
    }
    panel::dirty=true;
    return true;
}
static void status() {
    Serial.printf("NET %d %d %d %d %d %s\n",int(active),int(last.wifi),int(last.clock),int(last.self),last.code,last.text);
}
static bool receive(char *line) {
    if(strncmp(line,"NET ",4)) return false;
    if(!strcmp(line,"NET STATE")) { status(); return true; }
    if(active) { Serial.println("NET BUSY"); return true; }
    clear();
    bool ok=!strcmp(line,"NET TEST");
    if(!strncmp(line,"NET ASK ",8) && strlen(line)==98 && line[44]==' ') {
        line[44]=0;
        if(uuid(line+8) && !strncmp(line+45,"rock_esim_",10) &&
           strspn(line+55,"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")==43) {
            strcpy(request,line+8); strcpy(key,line+45); ok=true;
        }
    } else if(!strncmp(line,"NET GIVE ",9) && strlen(line)==82 && line[45]==' ') {
        line[45]=0;
        if(uuid(line+9) && uuid(line+46)) {
            strcpy(device,line+9); strcpy(token,line+46); ok=true;
        }
    }
    if(ok && start()) Serial.println("NET START");
    else { clear(); Serial.println("NET UNAVAILABLE"); }
    return true;
}
static void tick() {
    static bool held;
    bool p=M5Cardputer.Keyboard.isKeyPressed('p');
    if(p && !held && panel::mode==panel::HOME) {
        if(active) cancel=true;
        else if(!start()) { strcpy(last.text,"NEED C / WIFI"); panel::dirty=true; }
    }
    held=p;
    if(active && xQueueReceive(results,&last,0)) {
        clear(); active=inbox::busy=false;
        panel::dirty=true; status();
    }
}
}
static const char *poolLabel() {
    return direct::active?"P Stop  Wi-Fi...":direct::last.text[0]?direct::last.text:"T 集中 M 検知 W Eve";
}
