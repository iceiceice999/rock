#pragma once
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include "mii_ca.h"

// Only fixed public trial results. Never provision a GitHub token or a Noah cookie.
namespace inbox {
static Preferences prefs;
static String run, result, last;
static bool enabled, busy;
static uint32_t nextPoll;
struct Reply { char outcome[48]; };
static QueueHandle_t replies;
static bool digits(const char* s) {
    size_t n=strlen(s);
    return n>=8 && n<=16 && strspn(s,"0123456789")==n;
}
static bool valid(const char* s) {
    if (strlen(s)<43 || strlen(s)>46 || strncmp(s,"MII1-",5) || s[41]!='-' || strspn(s+42,"0123456789")!=strlen(s+42)) return false;
    for(int i=5;i<41;i++){
        if(i==13||i==18||i==23||i==28) { if(s[i]!='-') return false; }
        else if(!strchr("0123456789abcdef",s[i])) return false;
    }
    return true;
}
static String fetchResult() {
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.begin(prefs.getString("ssid").c_str(),prefs.getString("pass").c_str());
    for(int i=0;i<60 && WiFi.status()!=WL_CONNECTED;i++) delay(250);
    if(WiFi.status()!=WL_CONNECTED) return "WIFI";
    configTime(0,0,"time.cloudflare.com","time.google.com");
    for(int i=0;i<40 && time(nullptr)<1767225600;i++) delay(250);
    if(time(nullptr)<1767225600) return "CLOCK";
    WiFiClientSecure tls;
    tls.setCACert(miiCa);
    tls.setHandshakeTimeout(10);
    HTTPClient http;
    http.useHTTP10(true);
    http.setTimeout(9000);
    http.setUserAgent("Noah-Cardputer/1");
    if(!http.begin(tls,"https://api.github.com/repos/iceiceice999/rock/actions/runs/"+run+"/jobs?per_page=5")) return "TLS";
    const int code=http.GET();
    if(code!=200) return "HTTP"+String(code);
    StaticJsonDocument<384> filter;
    JsonObject f=filter["jobs"].createNestedObject();
    f["name"]=true; f["conclusion"]=true; f["workflow_name"]=true; f["run_id"]=true; f["head_branch"]=true;
    DynamicJsonDocument doc(3072);
    if(deserializeJson(doc,http.getStream(),DeserializationOption::Filter(filter))) return "JSON";
    for(JsonObject j:doc["jobs"].as<JsonArray>()){
        if(j["workflow_name"]!="mii offline trial" || j["head_branch"]!="main" ||
           j["run_id"].as<String>()!=run) continue;
        if(j["conclusion"]=="failure" || j["conclusion"]=="cancelled") return "FAILED";
        if(j["conclusion"]=="success" && valid(j["name"]|"")) return j["name"].as<String>();
    }
    return "WAIT";
}
static void worker(void*) {
    Reply r{};
    fetchResult().toCharArray(r.outcome,sizeof r.outcome);
    WiFi.disconnect(true,false);
    xQueueSend(replies,&r,0);
    vTaskDelete(nullptr);
}
static void begin() {
    replies=xQueueCreate(1,sizeof(Reply));
    enabled=replies && prefs.begin("mii_cloud",false);
    if(!enabled) return;
    run=prefs.getString("run","");
    String cached=prefs.getString("receipt","");
    if(run.length() && cached.startsWith(run+":") && valid(cached.c_str()+run.length()+1))
        result=cached.substring(run.length()+1);
    nextPoll=millis()+2500;
}
static void status() {
    Serial.printf("MII STATE %d %s %s\n",enabled && prefs.isKey("ssid"),run.length()?run.c_str():"-",
                  result.length()?result.c_str():busy?"FETCH":last.length()?last.c_str():"IDLE");
}
static bool receive(char *line) {
    if(strncmp(line,"MII ",4)) return false;
    char *cmd=line+4;
    if(!strcmp(cmd,"STATE")) { status(); return true; }
    if(!enabled || busy) {Serial.println("MII BUSY"); return true;}
    if(!strncmp(cmd,"WIFI ",5)){
        char* sep=strchr(cmd+5,' ');
        if(sep){
            *sep++=0;
            String ssid,pass;
            for(int k=0;k<2;k++){
                const char* p=k?sep:cmd+5;
                if(strlen(p)%2 || strspn(p,"0123456789abcdef")!=strlen(p)) break;
                while(*p){
                    char part[]={p[0],p[1],0};
                    char c=strtol(part,nullptr,16);
                    if(!c) {Serial.println("MII INVALID");return true;}
                    (k?pass:ssid)+=c; p+=2;
                }
            }
            if(ssid.length()>=1 && ssid.length()<=32 && pass.length()>=8 && pass.length()<=63){
                prefs.remove("ssid");
                if(prefs.putString("pass",pass) && prefs.putString("ssid",ssid)){
                    Serial.println("MII CONFIGURED");nextPoll=millis()+1000;return true;
                }
            }
        }
    } else if(!strncmp(cmd,"RUN ",4) && digits(cmd+4) && prefs.putString("run",cmd+4)){
        run=cmd+4; result=""; last=""; nextPoll=millis()+1200;
        status(); return true;
    } else if(!strcmp(cmd,"CLEAR") && prefs.clear()){
        run="";result="";last="";status();return true;
    }
    Serial.println("MII INVALID"); return true;
}
static bool tick(bool available){
    if(!enabled) return false;
    Reply r{};
    if(busy && xQueueReceive(replies,&r,0)){
        busy=false;last=r.outcome;
        if(valid(r.outcome)){
            if(prefs.putString("receipt",run+":"+last)) result=last;
            else last="SAVE";
        }
        nextPoll=millis()+((last=="WAIT")?90000:300000);
        status();return true;
    }
    if(available && !busy && digits(run.c_str()) && !result.length() && last!="FAILED" &&
       int32_t(millis()-nextPoll)>=0 && prefs.isKey("ssid")){
        nextPoll=millis()+90000;busy=true;
        if(xTaskCreate(worker,"mii-cloud",12288,nullptr,1,nullptr)!=pdPASS) {busy=false;last="RAM";}
        return true;
    }
    return false;
}
}
