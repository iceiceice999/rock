#pragma once
#include <string>
#include <atomic>

// Count requests to start a background scan. Never run a network worker.
static unsigned scans;
using QueueHandle_t = bool;
constexpr int pdPASS=1;
inline QueueHandle_t xQueueCreate(int,size_t) { return true; }
inline int xTaskCreate(void(*)(void*),const char*,int,void*,int,void*) { ++scans; return pdPASS; }
inline void vTaskDelete(void*) {}
inline void xQueueSend(bool,void*,int) {}
inline bool xQueueReceive(bool,void*,int) { return false; }
inline void configTime(int,int,const char*,const char*) {}
enum { WIFI_OFF, WIFI_STA, WL_CONNECTED };
struct {
    int radio=WIFI_OFF;
    bool mode(int next) { radio=next; return true; }
    int getMode() { return radio; }
    void persistent(bool) {}
    void begin(const char*,const char*) { assert(false); }
    int status() { return 0; }
    void disconnect(bool,bool) {}
} WiFi;
struct String : std::string {
    using std::string::string;
    String(const std::string &s): std::string(s) {}
    void toCharArray(char *d,size_t n) const { snprintf(d,n,"%s",c_str()); }
    bool startsWith(const char *s) const { return find(s)==0; }
    std::string substring(unsigned from,unsigned to=100) const { return substr(from,to-from); }
};
struct WiFiClientSecure {
    void setCACert(const char*) {}
    void setHandshakeTimeout(int) {}
    int read(uint8_t*,int) { return 0; }
};
struct HTTPClient {
    void useHTTP10(bool) {}
    void setTimeout(int) {}
    void setUserAgent(const char*) {}
    bool begin(WiFiClientSecure&,const String&) { return false; }
    void addHeader(const char*,const char*) {}
    void collectHeaders(const char**,int) {}
    int GET() { return 0; }
    String header(const char*) { return {}; }
    int getSize() { return 0; }
};
#include "../../src/inbox_store.h"
namespace inbox {
    bool busy=false, enabled=true;
    String run,result,last;
    InboxStore prefs;
}
