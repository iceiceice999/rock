#include <cassert>
#include <cstdio>
#include <string>
struct String : std::string {
    using std::string::string;
    void toCharArray(char *dest,size_t length) const { snprintf(dest,length,"%s",c_str()); }
};
#include "../src/inbox_store.h"
int main(){
    memset(flash,0xff,sizeof flash);
    InboxStore a;
    assert(a.begin());
    assert(a.selectRun("49225439551"));
    assert(a.wifi("test","sample-only"));
    InboxStore b;
    assert(b.begin() && !strcmp(b.current.run,"49225439551"));
    assert(!strcmp(b.current.ssid,"test"));
    interruptWrite=true;
    assert(!b.received("MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7"));
    interruptWrite=false;
    InboxStore c;
    assert(c.begin() && !c.current.receipt[0]);
    assert(c.received("MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7"));
    InboxStore d;
    assert(d.begin() && d.current.receipt[0]);
    assert(d.clear());
    InboxStore e;
    assert(e.begin() && !e.current.run[0] && !e.current.pass[0] && !e.current.receipt[0]);
    flash[0]^=1;
    flash[4096]^=1;
    InboxStore corrupt;
    assert(!corrupt.begin());
}
