#pragma once
#include <M5Cardputer.h>
#include "hold.h"
#include "frame.h"

namespace panel {
enum Mode { HOME, RECORD, DECODE, CHECK, BUILD, SAVED, ERROR, TRANSFER, IMAGE };
static Frame frame;
static Mode mode = HOME;
static Hold hold;
static uint32_t ping, started, painted;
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
    if (next != TRANSFER) frame.drop();
    mode = next;
    started = millis();
    snprintf(message, sizeof(message), "%s", text);
    dirty = true;
}
static void label(int x, int y, const char *text, uint16_t color = ink) {
    lcd.setTextColor(color, paper);
    lcd.drawString(text, x, y);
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
        label(9, 5, mode == HOME ? "Noah" : "Eve");
        label(152, 5, linked() ? "Mac  ON" : "Mac  OFF", linked() ? green : ink);
        lcd.drawFastHLine(9, 27, 222, ink);
        const char *bottom = "Enter 5秒で Eve";
        if (mode == HOME) {
            char info[48];
            snprintf(info, sizeof(info), "%s    %d / 8", healthy ? names[job.phase] : "ERROR", job.count);
            label(10, 41, info);
            label(10, 68, !healthy ? "保存・センサー異常" :
                  job.phase == DONE ? "測定完了・保存済み" :
                  job.phase == WAITING ? "測定待機中" : "動作中");
        } else if (mode == RECORD) {
            label(10, 36, "録音中   MIC", 0xc180);
            bottom = "Enter 終了   Del 取消";
        } else if (mode == CHECK) {
            lcd.setCursor(9, 32);
            lcd.setTextWrap(true);
            lcd.print(message);
            bottom = "Enter 実行   Del 取消";
        } else {
            label(10, 44, mode == DECODE ? "音声を認識中" : mode == BUILD ? "Eve が処理中" : mode == TRANSFER ? "画像を受信中" : message);
            bottom = mode == ERROR || mode == SAVED ? "Enter 戻る" : "Mac で処理中";
        }
        label(9, 111, bottom);
        dirty = false;
        previous = state;
    }
    painted = now;
    lcd.fillRect(8, 95, 224, 6, 0xe71c);
    unsigned pos = (now/12)%193;
    if (mode == RECORD) {
        lcd.fillRect(10, 70, 220, 10, 0xe71c);
        lcd.fillRect(10, 70, min(220, level / 35), 10, green);
        lcd.fillRect(8, 95, chunks*224/200, 6, orange);
    } else if (hold.down && !hold.fired && mode == HOME) {
        lcd.fillRect(8, 95, min(224u, unsigned((now-hold.start)*224/5000)), 6, orange);
    } else lcd.fillRect(8+pos, 95, 31, 6, orange);
}

static void begin() {
    auto cfg = M5.config();
    cfg.internal_spk = false;
    M5Cardputer.begin(cfg);
    if (lcd.width() < lcd.height()) lcd.setRotation((lcd.getRotation()+1) % 4);
    lcd.setBrightness(100);
    paint();
}

static bool receive(char *line) {
    if (strncmp(line, "EVE ", 4)) return false;
    const char *cmd = line + 4;
    if (!strcmp(cmd, "PING")) {
        ping = millis();
        Serial.printf("EVE READY %d %d %d %d %d\n", int(M5.getBoard()), lcd.width(), lcd.height(), int(mode), mic.isEnabled());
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
    } else if (!strncmp(cmd, "ASK ", 4) && mode == DECODE && cmd[4] && strlen(cmd+4)<sizeof(message)) {
        change(CHECK, cmd+4);
    } else if (!strcmp(cmd, "SAVED") && mode == BUILD) change(SAVED, "Mac に保存しました");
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
    bool fire = hold.update(down, millis());
    if (mode == IMAGE && (press || keys.del)) change(HOME);
    else if (mode == TRANSFER && millis()-started > 5000) change(ERROR, "受信時間切れ");
    else if (mode == HOME && fire) {
        if (!linked()) change(ERROR, "Mac に接続して下さい");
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
    } else if (mode == CHECK && press) {
        Serial.println("EVE BUILD");
        change(BUILD);
    } else if ((mode == SAVED || mode == ERROR) && (press || millis()-started > 6500)) change(HOME);
    else if ((mode == BUILD || mode == DECODE) && millis()-started > 270000) change(ERROR, "時間切れ");
    paint();
}
}
