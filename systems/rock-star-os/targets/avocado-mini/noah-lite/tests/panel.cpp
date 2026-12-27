// Run the actual panel + work scheduler on the host with a simulated display, radio and flash.
#include <algorithm>
#include <cassert>
#include "../src/store.h"
#include "panel_mock/network.h"
#include <M5Cardputer.h>
using std::min;
using std::max;

static uint32_t now=1000;
static uint32_t millis() { return now; }
static void delay(uint32_t step) { now+=step; }
static uint32_t esp_random() { return 17; }
static int temp_sensor_read_raw(uint32_t*) { return -1; }
#ifdef __APPLE__
static void explicit_bzero(void *buf,size_t len) { memset(buf,0,len); }
#endif
#define REG_SET_BIT(r,b) ((void)0)
#define REG_CLR_BIT(r,b) ((void)0)

static Store storage;
static Job job{};
static const char *names[]={"EMPTY"};
static bool healthy=true;
#include "../src/agent.h"
static void pollSensor() {}
static const char *poolLabel() { return ""; }
static const char *motionLabel() { return ""; }
namespace desk { static bool visible(); static void paint(); static void keys(); }
namespace spoken { static void open(); static void tick(); }
namespace pocket { static void open(); static void tick(); }
namespace lesson { static void open(); static void tick(); static void select(unsigned index,bool edit); static void motion(); }
#include "../src/panel.h"
#include "../src/pocket_ui.h"
namespace direct { bool active=false; }
namespace sensing { bool active() { return false; } }
namespace mini { bool active=false; }
static bool waveEnabled() { return false; }
#include "../src/work_runtime.h"
#include "panel_mock/voice.h"
#include "../src/voice_ui.h"
#include "../src/lesson_ui.h"

static void step(bool enter=false,bool del=false) {
    auto &keys=M5Cardputer.Keyboard.value;
    keys.enter=enter;
    keys.del=del;
    now+=5;
    panel::tick();
}

static void ask() {
    char ping[]="EVE PING", request[]="EVE ASK 文章を整える係を作って";
    Serial.lines.clear();
    panel::change(panel::DECODE);
    assert(panel::receive(ping));
    step();
    assert(panel::receive(request));
}

static void checkVoice() {
    ask();
    step(true);  // EVE ASK and Enter arrive within one loop.
    assert(panel::mode==panel::CHECK && Serial.lines.empty());
    assert(M5Cardputer.Display.text.find("文章を整える係を作って")!=std::string::npos);
    step(true);
    assert(panel::mode==panel::CHECK && Serial.lines.empty());
    step();
    step(true);
    step(true);
    assert(panel::mode==panel::BUILD && Serial.lines=="EVE BUILD\n");

    ask();  // Previous confirmation cannot arm another prompt.
    step(true);
    step(false,true);
    assert(panel::mode==panel::HOME && Serial.lines=="EVE CANCEL\n");

    ask();
    step();
    now+=3500;
    step(true);
    assert(panel::mode==panel::ERROR && Serial.lines.empty());

    ask();
    step();
    step(true);
    assert(Serial.lines=="EVE BUILD\n");

    panel::change(panel::DECODE);
    // 108 ASCII cells fit four rows, the next one cannot be silently cut off.
    char longPrompt[160]="EVE ASK ";
    memset(longPrompt+8,'W',109);
    Serial.lines.clear();
    assert(panel::receive(longPrompt));
    step(true);
    assert(panel::mode==panel::ERROR && Serial.lines=="EVE CANCEL\n");
    panel::change(panel::DECODE);
    char shorter[]="EVE SHORT", fallback[]="EVE FAIL";
    assert(panel::receive(shorter) && panel::receive(fallback));
    step();
    assert(panel::mode==panel::ERROR && M5Cardputer.Display.text.find("短く話し直して")!=std::string::npos);
}

static void restore() {
    storage=Store{};
    assert(storage.restore(job));
    desk::afterBoot();
    panel::change(panel::HOME);
}

static void checkInbox() {
    inbox::run="49225439551";
    inbox::result="MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7";
    assert(resident::control('C',true));
    restore();
    step();
    assert(M5Cardputer.Display.text.find("PRIME")!=std::string::npos);
    assert(resident::control('C',false));
    restore();
    step();
    assert(storage.team.registered && !resident::running());
    assert(M5Cardputer.Display.text.find("在庫合計 7個")!=std::string::npos);
    assert(M5Cardputer.Display.text.find("Job  5a5dd98c")!=std::string::npos);
}

static void checkScan() {
    strcpy(inbox::prefs.current.ssid,"test");
    desk::configure(true,true);
    assert(resident::toggle());
    now+=15000;
    desk::tick();
    assert(scans==0 && !inbox::busy);
    restore();
    assert(storage.agent.running && desk::book.enabled && desk::book.network);
    now+=15000;
    desk::tick();
    assert(scans==0 && !inbox::busy);
    assert(resident::toggle());
    desk::tick();
    assert(scans==1 && desk::fetching && inbox::busy);
    assert(!resident::toggle());  // A scan already in flight owns the radio.
}

static void enter() { step(true); step(); }
static void back() { step(false,true); step(); }
static void type(const char *s) {
    auto &keys=M5Cardputer.Keyboard.value;
    for(;*s;s++) {
        keys.word.assign(1,*s);
        step();
        keys.word.clear();
        step();
    }
}
static void reply(const char *s) { type(s); enter(); }
static void draftClassifier() {
    enter();  // New
    enter();  // Contains
    reply("mail");
    reply("urgent");
    reply("now");
    type("later");
    step(true);
    step(true); // Still holding the last field's Enter on the review screen.
    assert(pocket::page==pocket::REVIEW && pocket::library.count==0);
    step();
}
static void checkPocket() {
    using namespace pocket;
    memset(flash,0xff,sizeof flash);
    assert(inbox::prefs.begin());
    panel::change(panel::HOME);
    panel::ping=0;
    Serial.lines.clear();
    step();
    step(true);
    now+=5000;
    step(true);
    assert(panel::mode==panel::POCKET && page==SHELF);
    step(true);
    step();
    draftClassifier();
    assert(inbox::prefs.current.seq==0);
    back();
    assert(page==SHELF && inbox::prefs.current.seq==0);
    draftClassifier();
    now+=60000;
    step();
    assert(panel::mode==panel::HOME && inbox::prefs.current.seq==0);
    for(int i=0;i<5;i++) enter();
    assert(panel::mode==panel::POCKET);
    draftClassifier();
    enter();
    assert(page==SAVED_RULE && library.count==1 && inbox::prefs.current.seq==1);
    assert(!result[0] && !scans && Serial.lines.empty());
    back();

    // Reboot with no Mac, Wi-Fi settings or account. Never auto-run.
    library=Library{};
    inbox::prefs=InboxStore{};
    assert(inbox::prefs.begin() && !inbox::prefs.current.ssid[0]);
    type("g");
    assert(page==SHELF && library.count==1 && !strcmp(library.items[0].name,"mail"));
    enter();
    reply("urgent request");
    assert(page==RESULT && !strcmp(result,"now"));
    enter();
    enter();
    reply("ok");
    assert(page==RESULT && !strcmp(result,"later"));
    enter();

    // Edit the same slot. Change it into a threshold rule with a validation error.
    type("en");
    enter();
    enter();
    reply("a");
    assert(page==CONDITION && hint);
    back();
    reply("50");
    reply("high");
    reply("low");
    assert(page==REVIEW);
    enter();
    assert(page==SAVED_RULE && library.count==1);
    enter();
    enter();
    reply("50");
    assert(page==RESULT && !strcmp(result,"high"));
    enter();
    enter();
    reply("49");
    assert(page==RESULT && !strcmp(result,"low"));
    enter();

    type("n");
    enter();
    type("nn");
    enter();
    reply("mask");
    reply("alice");
    reply("guest");
    enter();
    enter();
    enter();
    reply("hi alice");
    assert(page==RESULT && !strcmp(result,"hi guest"));
    enter();
    type("x"); back();
    assert(page==SHELF && library.count==2);
    type("x"); enter();
    assert(library.count==1 && !strcmp(library.items[0].name,"mail"));

    type("n");
    enter();
    type("nnn");
    enter();
    reply("tea");
    reply("1");
    reply("ready");
    enter();
    assert(page==SAVED_RULE);
    enter();
    now=UINT32_MAX-1000;
    // The long gap ends the editor. An explicit start is still required.
    step();
    assert(panel::mode==panel::HOME);
    type("gn");
    enter();
    assert(page==COUNTING);
    now+=30000;
    step();
    assert(page==COUNTING && remaining==30);
    now+=30000;
    step();
    assert(page==RESULT && !strcmp(result,"ready"));
    enter();
    assert(Serial.lines.empty() && !scans);

    panel::local.start(now);
    step(false,true);
    step(false,true);
    step();
    assert(panel::mode==panel::HOME && panel::local.active);
    panel::local=LocalFocus{};

    // Full, duplicate, corrupt and interrupted writes must not silently replace another Agent.
    Rule copy=library.items[0];
    assert(!library.commit(inbox::prefs,library.count,&copy));
    const uint32_t seq=inbox::prefs.current.seq;
    strcpy(copy.name,"extra");
    interruptWrite=true;
    assert(!library.commit(inbox::prefs,library.count,&copy));
    interruptWrite=false;
    assert(inbox::prefs.begin() && library.load(inbox::prefs));
    assert(library.count==2 && inbox::prefs.current.seq==seq);
    for(unsigned i=2;i<capacity;i++) {
        copy.name[0]=char('0'+i);
        assert(library.commit(inbox::prefs,i,&copy));
    }
    assert(library.count==capacity && !library.commit(inbox::prefs,capacity,&copy));
    inbox::prefs.local[0]^=1;
    type("g");
    assert(page==DAMAGED);
    enter();
    assert(page==DAMAGED);
    back();
    assert(inbox::prefs.begin() && library.load(inbox::prefs) && library.count==capacity);
    memset(flash,0xff,sizeof flash);
    assert(inbox::prefs.begin());
}

#include "voice_ui_cases.h"
#include "lesson_ui_cases.h"
int main() {
    checkPocket();
    checkSpoken();
    checkLessons();
    memset(flash,0xff,sizeof flash);
    restore();
    checkVoice();
    checkInbox();
    checkScan();
}
