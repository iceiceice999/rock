#pragma once
#include "voice_book.h"
#include "pool_ca.h"

// Only the device-scoped voice service, with explicit foreground confirmation.
// No provisioning by USB, bearer on the source tree, cookie or automatic retry.
// A provisioned owner's board can supply a private reader at link time.
// Both current builds deliberately have no reader. No firmware fallback secret.
extern "C" bool eveVoiceReadDeviceKey(char*,size_t) __attribute__((weak));
namespace voicelink {
static bool deviceKey(char (&out)[65]) {
#ifdef NOAH_OWNER_PROTOTYPE
    return eveVoiceReadDeviceKey && eveVoiceReadDeviceKey(out,sizeof out) &&
           out[64]==0 && strspn(out,"0123456789abcdef")==64;
#else
    (void)out;
    return false;
#endif
}
static bool provisioned() {
    char secret[65]{};
    bool ok=deviceKey(secret);
    explicit_bzero(secret,sizeof secret);
    return ok;
}
static std::atomic<bool> done{false},cancelled{false};
static struct Request {
    uint8_t *audio;
    size_t bytes;
    char instruction[145],input[145],result[601];
    int code;
} work;
static int post() {
    WiFiClientSecure secure;
    secure.setCACert(poolCa);
    secure.setHandshakeTimeout(10);
    HTTPClient http;
    http.useHTTP10(true);
    http.setTimeout(25000);
    const bool hear=work.audio!=nullptr;
    String path=hear?"/api/eve/voice/v1/hear":"/api/eve/voice/v1/run";
    if(!destinations::open(http,secure,destinations::Work::Noah,path,true)) return 0;
    http.addHeader("Accept-Encoding","identity");
    char secret[65]{};
    bool ok=deviceKey(secret);
    if(ok) http.addHeader("Authorization",String("Bearer ")+secret);
    explicit_bzero(secret,sizeof secret);
    if(!ok) return 401;
    int code;
    if(hear) {
        http.addHeader("Content-Type","application/octet-stream");
        if(cancelled) return 0;
        code=http.POST(work.audio,work.bytes);
    } else {
        StaticJsonDocument<512> doc;
        doc["instruction"]=work.instruction;
        doc["input"]=work.input;
        uint8_t json[640]{};
        if(doc.overflowed() || measureJson(doc)>=sizeof json) return 400;
        http.addHeader("Content-Type","application/json");
        size_t bytes=serializeJson(doc,reinterpret_cast<char*>(json),sizeof json);
        code=cancelled?0:http.POST(json,bytes);
        explicit_bzero(json,sizeof json);
    }
    if(code!=200 || cancelled) return code;
    int n=http.getSize();
    if(n<=0 || n>int(hear?spoken::textBytes:spoken::answerBytes)) return 422;
    auto &stream=http.getStream();
    const uint32_t at=millis();
    for(int i=0;i<n;) {
        if(cancelled || millis()-at>=5000) return 0;
        int available=stream.available();
        if(available<=0) { if(!stream.connected()) return 0; delay(5); continue; }
        int got=stream.read(reinterpret_cast<uint8_t*>(work.result+i),min(available,n-i));
        if(got<=0) return 0;
        i+=got;
    }
    return spoken::printableText(work.result,size_t(n),!hear)?200:422;
}
static int exchange() {
    WiFi.persistent(false);
    if(cancelled || !WiFi.mode(WIFI_STA)) return 0;
    WiFi.begin(inbox::prefs.current.ssid,inbox::prefs.current.pass);
    for(int i=0;i<80 && !cancelled && WiFi.status()!=WL_CONNECTED;i++) delay(250);
    if(cancelled || WiFi.status()!=WL_CONNECTED) return 0;
    configTime(0,0,destinations::timeServer(0),destinations::timeServer(1));
    for(int i=0;i<40 && !cancelled && time(nullptr)<1767225600;i++) delay(250);
    if(cancelled || time(nullptr)<1767225600) return 0;
    return post();
}
static void worker(void*) {
    work.code=exchange();
    if(work.audio) explicit_bzero(work.audio,work.bytes);
    explicit_bzero(work.instruction,sizeof work.instruction);
    explicit_bzero(work.input,sizeof work.input);
    WiFi.disconnect(true,false);
    done.store(true);
    vTaskDelete(nullptr);
}
// The foreground keeps sole ownership of the audio until finish() returns true.
static bool start(uint8_t *audio,size_t bytes,const char *instruction,const char *input) {
    if(!inbox::busy || resident::running() || !inbox::prefs.current.ssid[0] || !provisioned()) return false;
    if(audio ? bytes<4000 || bytes>64000 || bytes%400 :
       !spoken::printableText(instruction,strlen(instruction)) || !spoken::printableText(input,strlen(input))) return false;
    done=false; cancelled=false;
    work=Request{};
    work.audio=audio;
    work.bytes=bytes;
    if(!audio) { strcpy(work.instruction,instruction); strcpy(work.input,input); }
    if(xTaskCreate(worker,"eve-voice",12288,nullptr,1,nullptr)==pdPASS) return true;
    explicit_bzero(&work,sizeof work);
    return false;
}
static void cancel() { cancelled=true; }
static bool finish(int &code,char (&out)[601]) {
    if(!done.load()) return false;
    code=cancelled?0:work.code;
    if(code==200) memcpy(out,work.result,sizeof out);
    explicit_bzero(&work,sizeof work);
    done=false;
    return true;
}
}
