#pragma once
#include <M5Cardputer.h>
#include "hold.h"
#include "taps.h"
#include "local_focus.h"
#include "vibrator.h"
#include "approval.h"
#include "frame.h"

namespace panel {
enum Mode { HOME, RECORD, DECODE, CHECK, BUILD, SAVED, ERROR, TRANSFER, IMAGE, APPROVE, HAND, ENTRY, POCKET, VOICE, LESSON };
static LocalFocus &local=storage.team.live.timer;
static bool wasC;
static bool localTone;
static bool wasA;
static bool wasT, wasV, armedKey, notice;
static uint32_t vSince, noticeAt;
static Approval approval;
static char ticket[33], site[41], trustLine[97];
static bool trustApproval;
static bool muteHold;
static auto &speaker = M5Cardputer.Speaker;
static Frame frame;
static Mode mode = HOME;
static Hold hold;
static Taps taps;
static uint32_t ping, started, painted;
static bool stopping, checkReady;
static bool wasDown, dirty = true;
static char message[160];
static int16_t pcm[2][800];
static unsigned slot, chunks;
static int level;
static auto &lcd = M5Cardputer.Display;
static auto &mic = M5Cardputer.Mic;
static constexpr uint16_t ink = 0x1083, paper = 0xffde, orange = 0xfc20, green = 0x048a;

static bool linked() { return ping && millis() - ping < 3500; }
static void change(Mode next, const char *text = "") {
    if (next!=HOME && localTone) { speaker.end(); localTone=false; }
    if (next != TRANSFER) frame.drop();
    if (next==BUILD && mode!=BUILD) stopping=false;
    if (next==CHECK) checkReady=false;
    mode = next;
    started = millis();
    snprintf(message, sizeof(message), "%s", text);
    dirty = true;
}
static void label(int x, int y, const char *text, uint16_t color = ink) {
    lcd.setTextColor(color, paper);
    lcd.drawString(text, x, y);
}
// Lay out complete UTF-8 characters in the four visible rows. The USB byte limit
// alone cannot guarantee that a mixed-width sentence fits above the controls.
static char checkLines[4][sizeof message];
static bool fitRequest(const char *text) {
    lcd.setFont(&fonts::lgfxJapanGothic_16);
    memset(checkLines,0,sizeof checkLines);
    unsigned row=0,used=0;
    while (*text) {
        const uint8_t lead=uint8_t(*text);
        if (lead<32 || lead==127 || (lead>=128 && lead<194) || lead>244) return false;
        const unsigned len=lead<128?1:lead<224?2:lead<240?3:4;
        for(unsigned i=1;i<len;i++) if((text[i]&0xc0)!=0x80) return false;
        memcpy(checkLines[row]+used,text,len);
        if(lcd.textWidth(checkLines[row])>222) {
            checkLines[row][used]=0;
            if(++row==4) return false;
            used=0;
            memcpy(checkLines[row],text,len);
        }
        text+=len;
        used+=len;
    }
    return true;
}
static void paint() {
    if (mode == IMAGE) return;
    uint32_t now = millis();
    if (!dirty && now - painted < 180) return;
    static int previous = -1;
    int state = int(mode)*100 + job.phase*2 + linked() + 1000*job.count + (hold.down?10000:0);
    if (dirty || state != previous) {
        lcd.fillScreen(paper);
        lcd.setFont(&fonts::lgfxJapanGothic_16);
        label(9, 5, mode == APPROVE ? (trustApproval ? "Noah  操作確認" : "Noah  入力確認") : (mode == HOME || mode==ENTRY) ? "Noah" : "Eve");
        label(152, 5, linked() ? "Mac  ON" : "Mac  OFF", linked() ? green : ink);
        lcd.drawFastHLine(9, 27, 222, ink);
        const char *bottom = vibrator::enabled ? "T 集中   V 振動ON   Enter Eve" : "A 常駐  T 集中  Enter Eve";
        if(mode==ENTRY) {
            desk::paint();
            bottom="Enter 次へ   Del 消す/戻る";
        } else if (mode == APPROVE && trustApproval) {
            label(9, 34, trustLine);
            label(9, 53, message);
            bottom = "Enter 許可   Del やめる";
        } else if (mode == APPROVE) {
            char row[21]{};
            strncpy(row, site, 20);
            label(9, 32, row);
            if (strlen(site) > 20) label(9, 50, site+20);
            label(9, 72, message, 0xb140);
            bottom = "Enter 許可   B 却下";
        } else if (mode == HOME && armedKey) {
            label(9,38,"U059 外付け振動のみ");
            label(9,65,"V 2秒長押しで切替");
            bottom="離すとキャンセル";
        } else if (mode == HOME && notice) {
            label(9,38,message,green);
            bottom="A 常駐  T 集中  Enter Eve";
        } else if (mode==HOME && desk::visible() && !local.test) {
            desk::paint();
#ifdef NOAH_OWNER_PROTOTYPE
            bottom="R戻 S停再 N次 J試算/読む";
#else
            bottom="R戻 S停再 N次 J読む";
#endif
        } else if (mode==HOME && storage.team.registered && !local.test &&
                   (resident::running() || local.active || !inbox::run.length())) {
            // Registration survives a reboot. A stopped team must not hide the inbox.
            const auto &p=storage.team.live;
            char line[64];
            snprintf(line,sizeof line,"A  %-4s   ADC %u   x%lu",storage.agent.running?"RUN":"HOLD",
                     storage.agent.live.last,(unsigned long)storage.agent.live.count);
            label(8,31,healthy?line:"Noah STORE ERROR",healthy?ink:orange);
            unsigned seconds=(local.left+999)/1000;
            snprintf(line,sizeof line,"T  %-4s   %02u:%02u   #%lu",!p.focusOn()?"HOLD":local.resting?"REST":"RUN",
                     seconds/60,seconds%60,(unsigned long)local.rounds);
            label(8,52,line,p.focusOn()?green:ink);
            snprintf(line,sizeof line,"C  %-4s   PRIME %lu",p.computing?"RUN":"HOLD",(unsigned long)p.largest);
            label(8,73,line,p.computing?green:ink);
            bottom=poolLabel();
        } else if (mode == HOME && local.active) {
            char line[48];
            snprintf(line,sizeof(line),"%s   %02lu:%02lu",local.paused?"停止中":local.test?"TEST":local.resting?"休憩":"集中",
                     (unsigned long)((local.left+999)/1000/60),(unsigned long)((local.left+999)/1000%60));
            label(9,37,line,green);
            snprintf(line,sizeof(line),"LOCAL   #%lu   %s",(unsigned long)local.rounds,vibrator::enabled?"U059 ON":"");
            label(9,66,line);
            bottom=local.paused?"T 再開    Del 終了":"T 一時停止    Del 終了";
        } else if (mode==HOME && storage.agent.running) {
            auto &a=storage.agent;
            char line[50];
            snprintf(line,sizeof line,"LOCAL   %08lx",(unsigned long)a.id);
            label(9,35,healthy?line:"保存・計測エラー",healthy?green:orange);
            snprintf(line,sizeof line,"ADC %u   N %lu   USB- %lu",a.live.last,
                    (unsigned long)a.live.count,(unsigned long)a.live.offline);
            label(9,64,line);
            bottom="A 停止   T 集中   Enter Eve";
        } else if (mode == HOME && inbox::run.length()) {
            if(inbox::result.length()){
                label(9,38,("Noah  在庫合計 "+inbox::result.substring(42)+"個").c_str(),green);
                label(9,66,("Job  "+inbox::result.substring(5,13)).c_str());
            } else {
                label(9,38,("Run "+inbox::run).c_str());
                label(9,66,inbox::busy?"Wi-Fi  取得中":inbox::last.length()?inbox::last.c_str():"成果待ち");
            }
        } else if (mode == HOME) {
            char info[48];
            snprintf(info, sizeof(info), "%s    %d / 8", healthy ? names[job.phase] : "ERROR", job.count);
            label(10, 41, info);
            label(10, 68, !healthy ? "保存・センサー異常" :
                  job.phase == DONE ? "測定完了・保存済み" :
                  job.phase == WAITING ? "測定待機中" : "動作中");
        } else if (mode == HAND) {
            label(10,37,message,green);
            if(mic.isRecording()) label(10,65,"「タイマー」と発声",orange);
            bottom="W 中止    端末内のみ";
        } else if (mode == RECORD) {
            label(10, 36, "録音中   MIC", 0xc180);
            bottom = "Enter 終了   Del 取消";
        } else if (mode == CHECK) {
            for(int i=0;i<4;i++) label(9,30+i*16,checkLines[i]);
            bottom = "Enter 実行   Del 取消";
        } else if (mode == SAVED) {
            lcd.setCursor(9, 32);
            lcd.setTextWrap(true);
            lcd.print(message);
            bottom = "Enter 戻る";
        } else if (mode == BUILD && strlen(message) > 42) {
            // The conditions, or what is still missing, take more than one line.
            lcd.setCursor(9, 32);
            lcd.setTextWrap(true);
            lcd.print(message);
            bottom = stopping ? "止めています" : "Mac で処理中   Del 止める";
        } else {
            label(10, 44, mode == DECODE ? "音声を認識中" : mode == BUILD ? (*message ? message : "Eve が処理中") : mode == TRANSFER ? "画像を受信中" : message);
            bottom = mode == ERROR ? "Enter 戻る" : mode == BUILD ? (stopping ? "止めています" : "Mac で処理中   Del 止める") : "Mac で処理中";
        }
        if (mode==HOME && !notice && !armedKey && motionLabel()[0]) bottom=motionLabel();
        if(mode==HOME && !desk::visible() && !motionLabel()[0] && !notice && !armedKey &&
           !hold.down && !local.test && !local.active && !inbox::busy) bottom=linked()?"G 係 U 声 H 手順 Enter Eve":"G 係 U 声 H 手順 Enter5秒";
        label(9, 111, bottom);
        dirty = false;
        previous = state;
    }
    painted = now;
    lcd.fillRect(8, 95, 224, 6, 0xe71c);
    if (mode == APPROVE) {
        lcd.fillRect(8, 95, 224 - min(224u, unsigned((now-started)*224/(trustApproval ? 60000 : 45000))), 6, orange);
        return;
    }
    unsigned pos = (now/12)%193;
    if (mode == RECORD) {
        lcd.fillRect(10, 70, 220, 10, 0xe71c);
        lcd.fillRect(10, 70, min(220, level / 35), 10, green);
        lcd.fillRect(8, 95, chunks*224/200, 6, orange);
    } else if (mode==HOME && local.active && !hold.down) {
        lcd.fillRect(8,95,local.left*224/(local.test?5000:local.resting?LocalFocus::rest:LocalFocus::work),6,green);
    } else if (hold.down && !hold.fired && mode == HOME) {
        lcd.fillRect(8, 95, min(224u, unsigned((now-hold.start)*224/5000)), 6, orange);
    } else lcd.fillRect(8+pos, 95, 31, 6, orange);
}

static void begin() {
    auto cfg = M5.config();
    cfg.internal_spk = true;
    M5Cardputer.begin(cfg);
    speaker.end();
    if (lcd.width() < lcd.height()) lcd.setRotation((lcd.getRotation()+1) % 4);
    lcd.setBrightness(100);
    paint();
}

// Bounded signed 8-bit PCM. Three buffers keep the two speaker slots alive.
static void speak(size_t bytes) {
    if ((mode != HOME && mode != IMAGE && mode != SAVED && mode != ERROR)
        || !bytes || bytes > 160000) {
        Serial.println("VOICE BUSY");
        return;
    }
    mic.end();
    localTone=false;
    if (!speaker.begin()) {
        Serial.println("VOICE ERROR");
        return;
    }
    speaker.setVolume(100);
    static int8_t wave[3][1024];
    Serial.setTimeout(900);
    size_t pos = 0;
    bool ok = true;
    while (pos < bytes) {
        size_t count = min(sizeof(wave[0]), bytes - pos);
        auto data = wave[(pos / 1024) % 3];
        Serial.printf("VOICE RX %u\n", unsigned(pos));
        if (Serial.readBytes(reinterpret_cast<char*>(data), count) != count) { ok = false; break; }
        uint32_t at = millis();
        while (speaker.isPlaying(0) >= 2 && millis()-at < 500) delay(1);
        if (speaker.isPlaying(0) >= 2 || !speaker.playRaw(data, count, 16000, false, 1, 0)) {
            ok = false;
            break;
        }
        pos += count;
        pollSensor();
        M5Cardputer.update();
        if (M5Cardputer.Keyboard.keysState().del) { ok = false; break; }
    }
    uint32_t at = millis();
    while (speaker.isPlaying(0) && millis()-at < 800) delay(1);
    ok = ok && !speaker.isPlaying(0);
    speaker.end();
    Serial.printf("VOICE %s %u\n", ok ? "DONE" : "STOP", unsigned(pos));
}

static bool receive(char *line) {
    if (strncmp(line, "EVE ", 4)) return false;
    const char *cmd = line + 4;
    if (!strcmp(cmd, "PING")) {
        ping = millis();
        Serial.printf("EVE READY %d %d %d %d %d\n", int(M5.getBoard()), lcd.width(), lcd.height(), int(mode), mic.isEnabled());
    } else if (mode==HAND || mode==ENTRY || mode==POCKET || mode==VOICE || mode==LESSON) { Serial.println("EVE BUSY");
    } else if (!strcmp(cmd,"LOCALTEST") && mode==HOME && !local.active && !inbox::busy) {
        local.start(millis(),true);
        dirty=true;
        Serial.println("LOCAL START 5");
    } else if (!strncmp(cmd, "SAY ", 4)) {
        speak(strtoul(cmd+4, nullptr, 10));
    } else if (!strncmp(cmd, "ASKREG ", 7) || !strncmp(cmd, "ASKTRUST ", 9)) {
        bool trust = !strncmp(cmd, "ASKTRUST ", 9);
        char *id = line + (trust ? 13 : 11);
        char *host = strchr(id, ' ');
        if (!host) return true;
        *host++ = 0;
        char *field = strchr(host, trust ? '|' : ' ');
        if (!field) return true;
        *field++ = 0;
        lcd.setFont(&fonts::lgfxJapanGothic_16);
        const bool validText = trust
            ? strlen(host)<sizeof(trustLine) && strlen(field)<=96 && lcd.textWidth(host)<=222 && lcd.textWidth(field)<=222
            : strlen(host)<=40 && strspn(host, "abcdefghijklmnopqrstuvwxyz0123456789.:-")==strlen(host) && strlen(field)<=39;
        if (!validId(id) || !*host || !*field || !validText || !linked() || (mode != HOME && mode != IMAGE && mode != SAVED)) {
            Serial.println("REG BUSY");
            return true;
        }
        strcpy(ticket, id);
        trustApproval = trust;
        if (trust) {
            strcpy(trustLine, host);
            site[0] = 0;
        } else {
            strcpy(site, host);
        }
        approval = {};
        mic.end();
        localTone=false;
        bool sound = speaker.begin();
        // Drain keys from the previous screen before showing the prompt.
        uint32_t guard = millis();
        do {
            M5Cardputer.update();
            delay(2);
        } while (millis() - guard < 350);
        M5Cardputer.update();
        if (M5Cardputer.Keyboard.isPressed() || !linked()) {
            speaker.end();
            Serial.println("REG BUSY");
            return true;
        }
        approval.ready = true;  // Guard elapsed with all keys released at the end.
        wasDown = false;
        change(APPROVE, field);
        vibrator::pulse();
        paint();
        if (sound) {
            speaker.setVolume(96);
            sound = speaker.tone(1250, 240);
        }
        Serial.printf("REG READY %s %d\n", ticket, sound);
    } else if (!strncmp(cmd, "CANCELREG ", 10) && mode == APPROVE && !strcmp(cmd+10, ticket)) {
        speaker.end();
        change(HOME);
    } else if (!strcmp(cmd, "FRAME") && (mode == BUILD || mode == HOME || mode == TRANSFER)) {
        if (lcd.width() == 240 && lcd.height() == 135 && frame.begin()) {
            change(TRANSFER);
            Serial.println("EVE RX 0");
        } else {
            change(ERROR, "画像メモリ不足");
            Serial.println("EVE BAD");
        }
    } else if (!strncmp(cmd, "PIX ", 4) && mode == TRANSFER) {
        if (frame.append(cmd+4)) {
            started = millis();
            Serial.printf("EVE RX %u\n", unsigned(frame.received()));
        } else {
            change(ERROR, "受信エラー");
            Serial.println("EVE BAD");
        }
    } else if (!strncmp(cmd, "SHOW ", 5) && mode == TRANSFER) {
        uint32_t crc = strtoul(cmd+5, nullptr, 16);
        auto pixels = frame.verify(crc);
        if (pixels && strlen(cmd+5) == 8) {
            lcd.setSwapBytes(false);
            lcd.pushImage(0, 0, 240, 135, pixels);
            lcd.waitDisplay();
            change(IMAGE);
            Serial.printf("EVE SHOWN %08x\n", unsigned(crc));
        } else {
            change(ERROR, "画像の照合失敗");
            Serial.println("EVE BAD");
        }
    } else if (!strncmp(cmd, "ASK ", 4) && mode == DECODE) {
        if(cmd[4] && strlen(cmd+4)<sizeof(message) && fitRequest(cmd+4)) change(CHECK, cmd+4);
        else {
            Serial.println("EVE CANCEL");
            change(ERROR, "短く話し直して下さい");
        }
    } else if (!strcmp(cmd, "SAVED") && mode == BUILD) change(SAVED, "Mac に保存しました");
    else if (!strncmp(cmd, "SAVED ", 6) && mode == BUILD) change(SAVED, cmd+6);
    else if (!strncmp(cmd, "TRY ", 4) && mode == BUILD && strlen(cmd+4)<sizeof(message)) change(BUILD, cmd+4);
    else if (!strcmp(cmd, "STOPPED") && mode == BUILD) change(ERROR, "止めました");
    else if (!strcmp(cmd, "SHORT") && mode == DECODE) change(ERROR, "短く話し直して下さい");
    else if (!strcmp(cmd, "FAIL") && (mode == BUILD || mode == DECODE)) change(ERROR, "処理失敗・再試行");
    return true;
}

static void finish(bool cancel) {
    mic.end();
    Serial.println(cancel ? "EVE CANCEL" : "EVE END");
    if (cancel) change(HOME);
    else change(DECODE);
}

static void tick() {
    M5Cardputer.update();
    auto &keys = M5Cardputer.Keyboard.keysState();
    bool down = keys.enter;
    bool press = down && !wasDown;
    wasDown = down;
    uint32_t now=millis();
    desk::keys();
    bool c=M5Cardputer.Keyboard.isKeyPressed('c');
    if (mode==HOME && c && !wasC && !down && !keys.del && !local.test) {
        if (!resident::control('C',!storage.team.live.computing)) {
            change(HOME,"LOCAL BUSY"); notice=true; noticeAt=now;
        }
    }
    wasC=c;
    bool a=M5Cardputer.Keyboard.isKeyPressed('a');
    if (mode==HOME && a && !wasA && !down && !local.test && !keys.del) {
        if (!resident::toggle()) { change(HOME,"LOCAL BUSY"); notice=true; noticeAt=now; }
        else notice=false;
    }
    wasA=a;
    bool t=M5Cardputer.Keyboard.isKeyPressed('t');
    bool v=M5Cardputer.Keyboard.isKeyPressed('v');
    if (localTone && (!speaker.isPlaying() || down)) { speaker.end(); localTone=false; }
    if (mode!=HOME || down || keys.del || t || !v) {
        if (armedKey) dirty=true;
        armedKey=false;
    } else if (!wasV) {
        armedKey=true; vSince=now; dirty=true;
    } else if (armedKey && now-vSince>=2000) {
        armedKey=false;
        if (vibrator::enabled) { vibrator::off(); change(HOME,"U059 OFF"); }
        else change(HOME,vibrator::arm() && vibrator::pulse()?"U059 ON":"U059 ERROR");
        notice=true; noticeAt=now;
    }
    if (mode!=HOME || (notice && now-noticeAt>2200)) {
        if (notice) dirty=true;
        notice=false;
    }
    if (mode==HOME && keys.del && local.active) {
        bool test=local.test;
        local=LocalFocus{}; dirty=true; notice=false;
        if (!test) { storage.team.changed=true; resident::save(); }
    } else if (mode==HOME && !down && !keys.del && !v && t && !wasT && !local.test) {
        if (!resident::control('T',!storage.team.live.focusOn())) {
            change(HOME,"LOCAL BUSY"); notice=true; noticeAt=now;
        } else notice=false;
    }
    wasT=t; wasV=v;
    auto before=(local.left+999)/1000;
    if (local.tick(now)) {
        if (!local.test) { storage.team.changed=true; resident::save(); }
        bool buzz=vibrator::pulse();
        bool beep=mode==HOME && !down && speaker.begin();
        localTone=beep;
        if (beep) { speaker.setVolume(96); beep=speaker.tone(990,200); }
        if (local.test && mode==HOME) {
            change(HOME,"LOCAL TEST OK");
            notice=true; noticeAt=now;
        }
        Serial.printf("LOCAL DONE %u %u %u\n",unsigned(local.rounds),unsigned(beep),unsigned(buzz));
    }
    if (local.test && !local.active) local=LocalFocus{};
    if (mode==HOME && before!=(local.left+999)/1000) dirty=true;
    static bool wasU;
    bool u=M5Cardputer.Keyboard.isKeyPressed('u');
    bool openVoice=u && !wasU && M5Cardputer.Keyboard.isPressed()==1;
    wasU=u;
    static bool wasG;
    bool g=M5Cardputer.Keyboard.isKeyPressed('g');
    bool openLocal=g && !wasG && M5Cardputer.Keyboard.isPressed()==1;
    wasG=g;
    // Let the existing timer continue while editing, but never reuse editor keys on HOME.
    static bool wasH;
    bool h=M5Cardputer.Keyboard.isKeyPressed('h');
    bool openSteps=h && !wasH && M5Cardputer.Keyboard.isPressed()==1;
    wasH=h;
    if (mode==POCKET || mode==VOICE || mode==LESSON) {
        hold.update(false,now);
        taps.update(down,false,now);
        if(mode==LESSON) lesson::tick();
        else if(mode==VOICE) spoken::tick(); else pocket::tick();
        return;
    }
    if (mode == APPROVE) {
        bool reject = trustApproval ? M5Cardputer.Keyboard.keysState().del
            : M5Cardputer.Keyboard.isKeyPressed('b') || M5Cardputer.Keyboard.isKeyPressed('B');
        // Diagnostics for the fictitious two-field test only. Never report text.
        if (!strcmp(site, "demo.example") && (press || reject)) {
            Serial.printf("REG KEY %s %s\n", ticket, reject ? "B" : "ENTER");
        }
        auto decision = approval.update(millis()-started, linked(), down, reject, trustApproval ? 60000 : 45000);
        if (decision != Approval::WAIT) {
            speaker.end();
            Serial.printf("REG %s %s\n", decision == Approval::ALLOW ? "ALLOW" :
                          decision == Approval::DENY ? "DENY" : "EXPIRE", ticket);
            change(SAVED, decision == Approval::ALLOW ? "今回のみ許可" :
                   decision == Approval::DENY ? "却下しました" : "確認期限切れ");
        }
        muteHold = true;
        hold.update(false, millis());
        taps.update(down, false, millis());
        paint();
        return;
    }
    if (!down) muteHold = false;
    bool fire = hold.update(down && !muteHold, millis());
    // Five presses take the same way in as the long press. Counted on the home screen only.
    fire = taps.update(down, mode == HOME && !muteHold && !keys.del, millis()) || fire;
    if (mode==HOME && !local.test && openSteps) { lesson::open(); return; }
    if (mode==HOME && !local.test && openVoice) { spoken::open(); return; }
    if (mode==HOME && !local.test && openLocal) { pocket::open(); return; }
    if (mode == IMAGE && (press || keys.del)) change(HOME);
    else if (mode == TRANSFER && millis()-started > 5000) change(ERROR, "受信時間切れ");
    else if (mode == HOME && fire) {
        if (!linked()) { pocket::open(); return; }
        else if (!mic.begin() || !mic.record(pcm[0], 800, 16000)) {
            mic.end();
            change(ERROR, "マイク起動失敗");
        } else {
            chunks = slot = level = 0;
            Serial.println("EVE START");
            change(RECORD);
        }
    } else if (mode == RECORD) {
        if (keys.del || !linked() || millis()-started > 13000) finish(true);
        else if (press || chunks >= 200) finish(false);
        else if (!mic.isRecording()) {
            if (!mic.record(pcm[slot^1], 800, 16000)) { finish(true); return; }
            level = 0;
            for (auto v : pcm[slot]) level = max(level, abs(int(v)));
            Serial.println("EVE PCM");
            if (Serial.write((uint8_t*)pcm[slot], sizeof(pcm[slot])) != sizeof(pcm[slot])) {
                finish(true); return;
            }
            slot ^= 1;
            ++chunks;
        }
    } else if (mode == CHECK && (keys.del || millis()-started > 60000)) {
        Serial.println("EVE CANCEL");
        change(HOME);
    } else if ((mode == CHECK || mode == BUILD || mode == DECODE) && !linked()) {
        change(ERROR, "Mac 接続切れ");
    } else if (mode == CHECK && checkReady && press) {
        Serial.println("EVE BUILD");
        change(BUILD);
    } else if (mode == BUILD && keys.del && !stopping) {
        // Shown as stopped only after the Mac answers. Something already being saved is not undone.
        Serial.println("EVE STOP");
        stopping = dirty = true;
    } else if ((mode == SAVED || mode == ERROR) && (press || millis()-started > (mode==SAVED && strlen(message)>42 ? 15000 : 6500))) change(HOME);
    else if ((mode == BUILD || mode == DECODE) && millis()-started > 270000) change(ERROR, "時間切れ");
    paint();
    // EVE ASK can arrive in the same loop as Enter. Sample release after the first draw.
    if (mode == CHECK && !checkReady) {
        lcd.waitDisplay();
        M5Cardputer.update();
        checkReady = !M5Cardputer.Keyboard.isPressed();
    }
}
}
