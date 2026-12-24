#pragma once
#include "mini_usb.h"
extern "C" void mini_restore_serial(void);

namespace mini {
// Retain only diagnostic counters in RTC memory across the deliberate soft
// reboot. A power loss can clear them. No audio, templates, Wi-Fi or identity.
struct Receipt {
    uint32_t magic, packets, drops, enrolled, wakes, actions, paused, resumed;
    uint32_t status, input, rejects, port, crc;
};
static RTC_NOINIT_ATTR Receipt receipt;
static uint32_t checksum() {
    return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(&receipt),offsetof(Receipt,crc));
}
static void report(bool portOnly=false) {
    if(receipt.magic!=0x44524a33 || checksum()!=receipt.crc) {
        Serial.println("MINI NONE"); return;
    }
    if(portOnly) {
        Serial.printf("MINI PORT %u %u %u %u %u %u\n",
            unsigned(!!(receipt.port & HOST_UP)), unsigned(!!(receipt.port & SEEN)),
            unsigned(!!(receipt.port & WAS_ENABLED)), unsigned(!!(receipt.port & ATTACHED)),
            unsigned(!!(receipt.port & BY_LIST)), unsigned(receipt.status));
        return;
    }
    Serial.printf("MINI RX %lu %lu %lu %lu %lu %lu %lu %lu %lu %lu\n",
        (unsigned long)receipt.packets,(unsigned long)receipt.drops,
        (unsigned long)receipt.enrolled,(unsigned long)receipt.wakes,
        (unsigned long)receipt.actions,(unsigned long)receipt.paused,
        (unsigned long)receipt.resumed,(unsigned long)receipt.status,
        (unsigned long)receipt.input,(unsigned long)receipt.rejects);
}
static bool active, held, wasEnter, prepared;
static Voice *voice;
static Segment *seg;
static uint32_t drawAt, until, previous, sampleEnd, startAt;
static const char *note="";
static bool oldD;
static void stamp() {
    receipt.packets=frames.load(); receipt.drops=lost.load();
    receipt.port=portState.load();
    receipt.status=unsigned(link.load()); receipt.crc=checksum();
}
static void feedback(const char *s,unsigned duration=1050) {
    note=s; until=millis()+duration;
    drawAt=0; seg->clear();
}

// Audible feedback lets the user keep the device in a pocket after setup.
// Allow the tone to decay before accepting any new speech.
static void cue(unsigned hz) {
    if(!panel::speaker.begin()) return;
    panel::speaker.setVolume(82);
    panel::speaker.tone(hz,100);
}
static void finish() {
    stamp();
    explicit_bzero(voice,sizeof *voice);
    explicit_bzero(seg,sizeof *seg);
    if(resident::running() || storage.team.changed) resident::save();
    panel::lcd.fillScreen(panel::paper);
    panel::label(10,47,"Eve   USB を戻します");
    delay(300);
    ESP.restart();
}

static void begin() {
    panel::mic.end(); panel::speaker.end(); panel::localTone=false;
    if(!WiFi.mode(WIFI_OFF)) return;
    receipt={}; receipt.magic=0x44524a33;
    active=true; held=true; startAt=millis();
    voice=new(std::nothrow) Voice;
    seg=new(std::nothrow) Segment;
    blocks=xQueueCreate(8,sizeof(Block));
    if(!voice || !seg || !blocks) {
        panel::lcd.fillScreen(panel::paper);
        panel::label(9,40,"DJI   RAM ERROR"); delay(1800); ESP.restart(); return;
    }
    Serial.end();
    // Arduino leaves both USB lines driven low on HWCDC.end().
    pinMode(USB_DM_GPIO_NUM,INPUT);
    pinMode(USB_DP_GPIO_NUM,INPUT);
    if(xTaskCreatePinnedToCore(host,"dji-rx",5120,nullptr,5,nullptr,0)!=pdPASS) link=NO_RAM;
}
static void enterIfRequested() {
    bool down=M5Cardputer.Keyboard.isKeyPressed('d');
    bool edge=down && !oldD; oldD=down;
    if(!edge || panel::mode!=panel::HOME || panel::hold.down || !healthy ||
       inbox::busy || resident::isolating || panel::local.test || waveEnabled() ||
       sensing::active() || direct::active) return;
    // Do not switch a live USB serial connection into host mode.
    if(millis()<2000 || millis()-resident::frameAt<1600 || panel::linked()) {
        panel::change(panel::HOME,"USB を外して D");
        panel::notice=true; panel::noticeAt=millis(); return;
    }
    begin();
}

static void paint(uint32_t now, bool live) {
    if(drawAt && now-drawAt<180) return;
    drawAt=now;
    stamp();
    auto &lcd=panel::lcd;
    lcd.fillScreen(panel::paper);
    lcd.setFont(&fonts::lgfxJapanGothic_16);
    panel::label(8,5,"Eve   /   DJI");
    Link state=link.load();
    unsigned port=receipt.port;
    const char *status=displayStatus(state,port,live,now-startAt);
    panel::label(137,5,status,live?panel::green:panel::ink);
    lcd.drawFastHLine(8,26,224,panel::ink);
    const char *title="受信機を接続";
    const char *help="USB-C   /   Mic Mini";
    if(state>=NO_RAM) { title="受信を停止"; help="D で終了後に再接続"; }
    else if(state==WAIT_RX && now-startAt>=5000) {
        if(!(port & HOST_UP)) {
            title="USB ホスト準備中"; help="続く場合は D で終了";
        } else if(port & ATTACHED) {
            title="USB 機器を確認中"; help="識別が終わるまで待つ";
        } else {
            title=port & SEEN?"USB 接続が切れました":"USB 接続信号なし";
            help="受信機の接続を確認";
        }
    } else if(!live && state==STREAM) {
        title="音声データ待ち"; help="受信機を確認";
    } else if(!live && state!=WAIT_RX) {
        title="USB 設定中"; help="受信開始まで待つ";
    } else if(live) {
        bool prompt=voice->mode<READY;
        if(voice->mode==ENROLL_WAKE) title="1/2   イヴ 起きて";
        if(voice->mode==ENROLL_TIMER) title="2/2   タイマー";
        if(voice->mode==READY) title="待機   イヴ 起きて";
        if(voice->mode==COMMAND) title="Eve 起動   タイマー";
        help=prompt ? (prepared?"今 話してください":"Enter で見本を録音") :
             (voice->mode==READY?"声で呼びかけて":"6秒以内に話して");
        if(int32_t(until-now)>0) help=note;
    }
    panel::label(8,32,title);
    panel::label(8,56,help,panel::green);
    unsigned width=live?min(222u,unsigned(32*log10f(1.f+seg->level))):0;
    lcd.drawFastHLine(8,81,222,0xbdb6);
    lcd.fillRect(8,79,width,5,panel::green);
    char line[48];
    snprintf(line,sizeof line,"Wake %u   Timer %u  %s",unsigned(receipt.wakes),unsigned(receipt.actions),
        storage.team.live.focusOn()?"RUN":"HOLD");
    if(state==WAIT_RX && now-startAt>=5000)
        snprintf(line,sizeof line,"USB   Seen %u   En %u",unsigned(!!(port&SEEN)),unsigned(!!(port&WAS_ENABLED)));
    panel::label(8,88,line);
    panel::label(8,111,"D 終了    R 再登録");
}

static void onWord(uint32_t now) {
    Event event=voice->accept(seg->word,now);
    seg->clear();
    switch(event) {
    case NEXT:
        prepared=false; receipt.enrolled=1; feedback("見本 1 OK"); break;
    case ARMED:
        prepared=false; receipt.enrolled=2; feedback("登録完了"); break;
    case AWAKE:
        ++receipt.wakes; cue(1300); feedback("起動   指示をどうぞ",350); break;
    case TIMER: {
        bool on=!storage.team.live.focusOn();
        if(!healthy || !resident::control('T',on)) {
            feedback("保存エラー",2400); break;
        }
        ++receipt.actions;
        if(on) ++receipt.resumed; else ++receipt.paused;
        cue(on?1660:680);
        feedback(on?"タイマー 開始・再開":"タイマー 一時停止",1800);
        break;
    }
    case RETRY:
    case MISS:
    case EXPIRED:
        ++receipt.rejects; prepared=false;
        feedback(event==EXPIRED?"時間切れ":"もう一度"); break;
    default: break;
    }
    stamp();
}

static void tick() {
    M5Cardputer.update();
    bool d=M5Cardputer.Keyboard.isKeyPressed('d');
    bool enter=M5Cardputer.Keyboard.keysState().enter;
    bool press=enter && !wasEnter; wasEnter=enter;
    if((d && !held) || M5Cardputer.Keyboard.keysState().del) {finish();return;}
    held=d;
    uint32_t now=millis();
    if(panel::local.tick(now)) { storage.team.changed=true; resident::save(); cue(990); feedback("タイマー 区切り"); }
    uint32_t rx=lastGood.load();
    bool live=link==STREAM && rx && uint32_t(millis()-rx)<200;
    if(!live || M5Cardputer.Keyboard.isKeyPressed('r')) {
        prepared=false;
        if(voice->mode!=ENROLL_WAKE || seg->warm) {
            explicit_bzero(voice,sizeof *voice); explicit_bzero(seg,sizeof *seg);
            if(live) receipt.enrolled=0;
        }
        xQueueReset(blocks);
        paint(now,live); return;
    }
    if(press && voice->mode<READY) {
        prepared=true; seg->clear(); sampleEnd=now+6000;
        feedback("用意...",350);
    }
    if(prepared && int32_t(now-sampleEnd)>=0) {
        prepared=false; feedback("Enter で再試行");
    }
    if(voice->tick(now)==EXPIRED) feedback("時間切れ");
    Block block;
    while(xQueueReceive(blocks,&block,0)==pdTRUE) {
        if(previous && block.seq!=previous+1) seg->clear();
        previous=block.seq;
        if(int32_t(until-millis())>0 || (!prepared && voice->mode<READY && seg->warm>=16)) {
            float level=0;
            for(auto x:block.data) level+=float(x)*x;
            seg->level=unsigned(sqrtf(level/400));
        } else if(seg->feed(block.data) && link==STREAM && millis()-lastGood.load()<200) {
            onWord(millis());
        }
        if(seg->level>receipt.input) receipt.input=seg->level;
    }
    paint(millis(),live);
}
}
