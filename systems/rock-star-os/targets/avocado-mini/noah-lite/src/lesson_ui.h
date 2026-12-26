#pragma once
#include "lesson_ble.h"
#include "lesson_sense.h"
#include "lesson_japanese.h"

namespace lesson {
enum Page { DESK, RECORDING, LENGTH, RENAMING, REVIEW, SAVED, PREVIEW, RUNNING, MEASURE,
            FINISHED, TILT, INVITE, RADIO, TEXT, SAY, ERROR_MSG, EXIT };
static Page page;
static LessonSense sensor;
static LessonBle ble;
static Steps plan;
static char name[13],previousName[13], digits[4], text[145];
static unsigned index,step,total,seconds;
static bool released,failed,calibrated;
static uint32_t since,started;
static const char *hint;

static const char *hintOr(const char *fallback) { return hint?hint:fallback; }
static void list() {
    char line[64];
    for(unsigned i=0;i<plan.count();i++) {
        plan.describe(i,line);
        panel::label(7,30+19*i,line);
    }
}
static void draw() {
    using spoken::heading;
    using spoken::message;
    using panel::label;
    char title[80],line[64];
    switch(page) {
        case DESK:
            heading("Eve   手順を覚える","Enter 新規   Del 終了");
            message("Space  傾けて選ぶ","B  スマホから文字","G  保存した係の一覧");
            break;
        case RECORDING:
            snprintf(title,sizeof title,"操作を記録   %u/4",plan.count());
            heading(title,"Enter 確認  Del 消す/戻る");
            if(plan.count()) plan.describe(plan.count()-1,line);
            label(7,30,hintOr(plan.count()?line:"キーか合図を順番に"),hint?panel::orange:panel::green);
            label(7,50,"2 集中25分 5 休憩5分 P 実測");
            label(7,69,"T 分  S 秒  B 音  W 待つ");
            label(7,88,"C 数える  U 合図  A 名前");
            break;
        case MEASURE:
            heading("操作の長さを覚える","P 記録   Del 取消");
            snprintf(line,sizeof line,"%u 秒",seconds);
            message(line,"終わったら P を押す","1 から 999 秒");
            break;
        case LENGTH:
            heading(total=='T'?"何分後に通知？":"何秒後に通知？","Enter 追加  Del 消す/戻る");
            message(digits,hintOr("1 から 999 まで"));
            break;
        case RENAMING:
            heading("手順の名前","Enter 決定  Del 消す/戻る");
            message(name,hintOr("英数字など 12 文字"));
            break;
        case REVIEW: case PREVIEW:
            snprintf(title,sizeof title,"%s  %s",name,eventName(plan.trigger));
            heading(title,page==REVIEW?"N 合図 Enter 保存 Del 戻る":"Enter 開始  Del 取消");
            list();
            if(plan.label[0]) label(131,30,plan.label,panel::green);
            break;
        case SAVED:
            heading("本体に保存しました","Enter 見る   Del 終了");
            message(name,"U  声の合図を教える",plan.trigger==4?"M  周囲の動きで提案":
                    plan.trigger?"H から Space で傾き":"G からも使えます");
            break;
        case RUNNING: {
            const char c=plan.kind(step);
            snprintf(title,sizeof title,"%s  %u/%u",name,step+1,plan.count());
            heading(title,c=='W'?"Enter 続き  Del 中止":c=='C'?"Enter +1 Space 次 Del 中止":"Del 中止");
            plan.describe(step,line);
            label(7,32,line);
            if(c=='C') snprintf(line,sizeof line,"%u 個",total);
            else if(c=='W') strcpy(line,"準備できたら Enter");
            else if(c!='B') snprintf(line,sizeof line,"残り %u 分 %02u 秒",seconds/60,seconds%60);
            else strcpy(line,"♪");
            label(7,57,line,panel::green);
            label(7,82,plan.label);
            break;
        }
        case FINISHED:
            heading("手順が終わりました","Enter 戻る  Del 終了");
            message(name,plan.label);
            break;
        case TILT:
            heading("傾きで選ぶ","Del 中止");
            if(!calibrated) message("平らに置いて","1 秒ほど静止");
            else message("左か右に傾けるか","画面側を起こして","そのまま 1 秒");
            break;
        case INVITE:
            heading("Bluetooth で受信","Enter 90秒間  Del 取消");
            message("スマホの文字を 1 件","音声は受け取りません","まだ保存しません");
            break;
        case RADIO:
            heading("Eve Note  文字を待つ","Del 受信を終了");
            snprintf(line,sizeof line,"番号  %06lu",(unsigned long)ble.passkey());
            message(line,"自分のスマホに入力","90 秒以内に送信");
            break;
        case TEXT:
            heading("届いた文を確認","Enter 手順に変換 Del 取消");
            spoken::lines();
            break;
        case ERROR_MSG:
            heading("手順を確認",failed?"Del 終了":"Enter 戻る  Del 終了");
            message(hint);
            break;
        default: return;
    }
    panel::lcd.waitDisplay();
}
static void show(Page next,const char *reason=nullptr) {
    page=next;
    released=false;
    since=millis();
    hint=reason;
    draw();
}
static void clearText() {
    explicit_bzero(text,sizeof text);
    explicit_bzero(panel::checkLines,sizeof panel::checkLines);
}
static void reset() {
    sensor.end();
    ble.end();
    clearText();
    plan=Steps{};
    memset(name,0,sizeof name);
    memset(digits,0,sizeof digits);
    memset(previousName,0,sizeof previousName);
    failed=false;
}
static void menu() {
    reset();
    if(!ble.end()) { failed=true; show(ERROR_MSG,"無線停止失敗 再起動を"); return; }
    show(DESK);
}
static void close() {
    reset();
    if(M5Cardputer.Keyboard.isPressed()) { page=EXIT; return; }
    inbox::busy=false;
    panel::muteHold=false;
    panel::change(panel::HOME);
}
static bool begin() {
    if(inbox::busy || resident::isolating || sensing::active() || direct::active || waveEnabled()) {
        panel::change(panel::HOME,"通信や計測を確認");
        panel::notice=true;
        panel::noticeAt=millis();
        return false;
    }
    panel::change(panel::LESSON);
    inbox::busy=true;
    reset();
    if(!inbox::enabled || !inbox::prefs.part || !pocket::library.load(inbox::prefs)) {
        failed=true; show(ERROR_MSG,"保存領域を確認"); return false;
    }
    return true;
}
static void open() { if(begin()) show(DESK); }
static void select(unsigned which,bool edit) {
    if(!begin()) return;
    if(which>=pocket::library.count) { show(ERROR_MSG,"係を確認"); return; }
    const auto &r=pocket::library.items[which];
    if(r.kind!=pocket::ROUTINE || !plan.read(r.condition,r.yes,r.no)) { show(ERROR_MSG,"手順を確認"); return; }
    index=which;
    strcpy(name,r.name);
    show(edit?RECORDING:PREVIEW);
}
static void motion() {
#ifdef ARDUINO
    if(!inbox::enabled || !inbox::prefs.part || !pocket::library.load(inbox::prefs)) return;
    int which=pocket::library.binding(4);
    if(which<0) return;
    sensing::stop();
    select(unsigned(which),false);
#endif
}
static bool fresh() {
    index=pocket::library.count;
    if(index>=pocket::capacity) { show(ERROR_MSG,"G で空きを作って下さい"); return false; }
    unsigned id=0;
    do { snprintf(name,sizeof name,"Step%u",++id); } while(pocket::library.duplicate(name));
    return true;
}
static void review() {
    if(!plan.count()) { show(RECORDING,"まず操作を 1 つ"); return; }
    if(!pocket::printable(name) || pocket::library.duplicate(name,index)) { show(RENAMING,"名前を確認"); return; }
    if(pocket::library.binding(plan.trigger,index)>=0) { show(RECORDING,"同じ合図が使用中"); plan.trigger=0; return; }
    show(REVIEW);
}
static void save() {
    pocket::Rule rule{};
    rule.kind=pocket::ROUTINE;
    strcpy(rule.name,name);
    strcpy(rule.condition,plan.code);
    strcpy(rule.yes,plan.label);
    rule.no[0]='0'+plan.trigger;
    if(!pocket::library.commit(inbox::prefs,index,&rule)) {
        failed=true;
        show(ERROR_MSG,"保存失敗 再起動を");
        return;
    }
    show(SAVED);
}
static void bindVoice() {
    const unsigned which=index;
    reset();
    inbox::busy=false;
    spoken::open();
    if(panel::mode!=panel::VOICE || spoken::screen!=spoken::MENU) return;
    if(spoken::book.used>=spoken::cues) { spoken::alert("合図は 3 件まで"); return; }
    spoken::option=3+which;
    spoken::pick();
}
static void chime() {
    if(panel::localTone) { panel::speaker.end(); panel::localTone=false; }
    if(panel::speaker.begin()) {
        panel::speaker.setVolume(80);
        panel::localTone=true;
        panel::speaker.tone(990,230);
    }
}
static void run(unsigned k) {
    step=k;
    if(step>=plan.count()) { show(FINISHED); return; }
    total=0;
    const char c=plan.kind(step);
    started=millis();
    seconds=plan.value(step)*(c=='S'?1:60);
    if(c=='B') chime();
    show(RUNNING);
}
static void advance(uint32_t now,bool enter,bool space) {
    const char c=plan.kind(step);
    if(c=='W') { if(enter) run(step+1); return; }
    if(c=='C') {
        if(enter && total<999999) { ++total; draw(); }
        if(space) run(step+1);
        return;
    }
    if(c=='B') { if(now-started>=400) run(step+1); return; }
    unsigned duration=plan.value(step)*(c=='S'?1:60);
    unsigned elapsed=(now-started)/1000;
    if(elapsed>=duration) { chime(); run(step+1); }
    else if(seconds!=duration-elapsed) { seconds=duration-elapsed; draw(); }
}

// Combine previously taught cues without starting the underlying jobs.
// Never turn a saved input, an affirmation or a BLE message into a keypress.
static void say() {
    if(plan.count()==4) { show(RECORDING,"4 つまでです"); return; }
    if(!spoken::library.load(inbox::prefs) || !spoken::book.used) {
        show(RECORDING,"先に U で合図を登録"); return;
    }
    spoken::choice=0;
    spoken::stopped=false;
    spoken::record(spoken::LISTEN);
    if(spoken::screen!=spoken::LISTEN) { show(RECORDING,"マイク起動失敗"); return; }
    page=SAY;
    since=millis();
    released=false;
}
static void listen(bool del) {
    int id=-2;
    if(del) panel::mic.end();
    else {
        spoken::capture(false,false,&id);
        if(id==-2 && spoken::screen==spoken::LISTEN) return;
    }
    spoken::clearInput();
    spoken::screen=spoken::EXITING;
    Steps expanded;
    bool fits=id>=0;
    if(fits) {
        const auto &a=spoken::book.items[id].action;
        if(a.minutes) fits=expanded.add('T',a.minutes);
        else {
            const int target=a.find(pocket::library);
            if(target<0) fits=false;
            else {
                const auto &r=pocket::library.items[target];
                // Inline only a validated list of local steps. No nested calls,
                // no trigger or text inherited from the source.
                fits=r.kind==pocket::ROUTINE && !r.yes[0] && expanded.read(r.condition,r.yes,r.no);
            }
        }
    }
    explicit_bzero(&spoken::library,sizeof spoken::library);
    if(del) { show(RECORDING); return; }
    if(!fits) { show(RECORDING,id<0?"合図が違います":"時間か無題の手順を"); return; }
    if(plan.count()+expanded.count()>4) { show(RECORDING,"合計 4 つまでです"); return; }
    for(unsigned i=0;i<expanded.count();i++) plan.add(expanded.kind(i),expanded.value(i));
    show(RECORDING);
}
static void input(bool enter,bool del,char c) {
    char *buf=page==LENGTH?digits:name;
    const size_t n=strlen(buf);
    if(del) {
        if(!n) {
            if(page==RENAMING) strcpy(name,previousName);
            show(RECORDING);
            return;
        }
        buf[n-1]=0;
    } else if(enter) {
        if(page==LENGTH) {
            uint32_t amount=0;
            if(!pocket::number(buf,amount) || !plan.add(char(total),amount)) {
                show(LENGTH,"1 から 999 まで"); return;
            }
        } else if(!pocket::printable(name) || pocket::library.duplicate(name,index)) {
            show(RENAMING,"別の名前を入力"); return;
        }
        show(RECORDING);
        return;
    } else if(page==LENGTH) {
        if(c>='0' && c<='9' && n<3) { buf[n]=c; buf[n+1]=0; }
    } else if(c>=33 && c<=126 && n<12) { buf[n]=c; buf[n+1]=0; }
    show(page);
}
static void recordKey(char c) {
    if(c=='a') { strcpy(previousName,name); name[0]=0; show(RENAMING); return; }
    if(plan.count()>=4) { show(RECORDING,"4 つまでです"); return; }
    switch(c) {
        case 'u': say(); return;
        case 'p': started=millis(); seconds=0; show(MEASURE); return;
        case 't': case 's': total=c=='t'?'T':'S'; digits[0]=0; show(LENGTH); return;
        case '2': plan.add('F',25); break;
        case '5': plan.add('R',5); break;
        case 'b': plan.add('B'); chime(); break;
        case 'c': plan.add('C'); break;
        case 'w': plan.add('W'); break;
        default: return;
    }
    show(RECORDING);
}
static void receive() {
    int result=ble.poll(text);
    if(!result) return;
    if(!ble.end()) { clearText(); failed=true; show(ERROR_MSG,"無線停止失敗 再起動を"); return; }
    if(result<0 || !panel::fitRequest(text)) { clearText(); show(ERROR_MSG,"受信できません"); return; }
    show(TEXT);
}
static void tilt(uint32_t now) {
    int event=sensor.poll(now);
    if(event<0) { show(ERROR_MSG,"傾きを検出できません"); return; }
    if(event>0) {
        int pos=pocket::library.binding(unsigned(event));
        if(pos<0) { show(ERROR_MSG,"未登録の向きです"); return; }
        inbox::busy=false;
        select(unsigned(pos),false);
        return;
    }
    if(calibrated!=sensor.ready()) { calibrated=sensor.ready(); draw(); }
}
static void tick() {
    auto &kbd=M5Cardputer.Keyboard;
    const auto &keys=kbd.keysState();
    if(page==EXIT) { if(!kbd.isPressed()) close(); return; }
    bool one=released && kbd.isPressed()==1;
    bool enter=one && keys.enter,del=one && keys.del,space=one && keys.space;
    char c=one && keys.word.size()==1?keys.word[0]:0;
    released=!kbd.isPressed();
    uint32_t now=millis();
    if(page==SAY) { listen(del); return; }
    if(page==MEASURE) {
        unsigned elapsed=(now-started)/1000;
        if(del || elapsed>999) { show(RECORDING,del?nullptr:"実測は 999 秒まで"); return; }
        if(c=='p' && elapsed) { plan.add('S',elapsed); show(RECORDING); return; }
        if(elapsed!=seconds) { seconds=elapsed; draw(); }
        return;
    }
    if(page==RUNNING) { if(del) menu(); else advance(now,enter,space); return; }
    if(now-since>=(page==RADIO?90000u:60000u)) {
        if(page==RADIO && !ble.end()) { failed=true; show(ERROR_MSG,"無線停止失敗 再起動を"); return; }
        close(); return;
    }
    if(del) {
        if(page==DESK || page==ERROR_MSG || page==SAVED || page==FINISHED) close();
        else if(page==LENGTH || page==RENAMING) input(false,true,0);
        else if(page==RECORDING && plan.count()) { plan.undo(); show(RECORDING); }
        else if(page==REVIEW) show(RECORDING);
        else menu();
        return;
    }
    if(page==RADIO) { receive(); return; }
    if(page==TILT) { tilt(now); return; }
    if(!one || failed) return;
    switch(page) {
        case DESK:
            if(enter && fresh()) show(RECORDING);
            else if(c=='b' && fresh()) show(INVITE);
            else if(c=='g') { reset(); inbox::busy=false; pocket::open(); }
            else if(space) {
                if(!sensor.begin()) { show(ERROR_MSG,"傾きセンサーを確認"); return; }
                calibrated=false; show(TILT);
            }
            break;
        case INVITE:
            if(enter) {
                if(resident::running()) show(ERROR_MSG,"A T C を止めて下さい");
                else if(ble.begin()) show(RADIO);
                else { ble.end(); show(ERROR_MSG,"Bluetooth 起動失敗"); }
            }
            break;
        case TEXT:
            if(enter) {
                bool ok=parse(text,plan);
                clearText();
                if(ok) review();
                else show(ERROR_MSG,"例 25分集中して5分休憩");
            }
            break;
        case RECORDING: if(enter) review(); else recordKey(c); break;
        case LENGTH: case RENAMING: input(enter,false,c); break;
        case REVIEW:
            if(enter) save();
            else if(c=='n') {
                do { plan.trigger=(plan.trigger+1)%5; } while(pocket::library.binding(plan.trigger,index)>=0);
                show(REVIEW);
            }
            break;
        case SAVED: if(enter) show(PREVIEW); else if(c=='u') bindVoice(); break;
        case PREVIEW: if(enter) run(0); break;
        case ERROR_MSG: case FINISHED: if(enter) menu(); break;
        default: break;
    }
}
}
