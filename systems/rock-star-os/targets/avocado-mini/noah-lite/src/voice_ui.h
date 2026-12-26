#pragma once
#include "voice_book.h"
#include "voice_codec.h"

// Foreground voice mode. Del cancels. Each screen and each recording needs
// a fresh key press. Only approved, on-device definitions go into the journal.
namespace spoken {
enum Screen { MENU, PICK, TEACH, LISTEN, REVIEW_CUE, MATCHED, BEFORE, SPEAK, SEND, WAITING_REPLY,
              REVIEW_PROMPT, REVIEW_INPUT, REVIEW_TARGET, REMOVE, SAVED_OK, ALERT, ANSWER, EXITING };
static Screen screen;
static Library library;
static Book &book=library.book;
static Entry pending;
static unsigned choice,option,slot,blocks,offset,following;
static bool released,closed,executing,hearing,stopped,locked;
static const char *warning;
static uint32_t since;
static uint8_t *audio;
static size_t audioCapacity;
static voicecodec::Encoder encoder;
static char response[601];
static Word &word=hand::current; // The hand sensor cannot run while this screen is open.
static bool cueSelected() { return choice>=2 && choice<book.used+2; }
static bool promptSelected() { return choice>=book.used+2 && choice<book.used+book.online+2; }
static const char *instruction() { return promptSelected()?book.instructions[choice-book.used-2]:""; }
static const char *actionName(const Action &a) {
    return a.minutes==1?"1 分タイマー":a.minutes==5?"5 分タイマー":a.minutes==25?"25 分タイマー":a.name;
}
static void clearAudio() {
    if(audio) {
        explicit_bzero(audio,audioCapacity);
        free(audio);
        audio=nullptr;
        audioCapacity=0;
    }
    encoder.reset();
}
static void clearSpeech() {
    explicit_bzero(&word,sizeof word);
    explicit_bzero(panel::pcm,sizeof panel::pcm);
}
static void clearInput() {
    clearSpeech();
    clearAudio();
    explicit_bzero(response,sizeof response);
    explicit_bzero(panel::checkLines,sizeof panel::checkLines);
    explicit_bzero(&pending,sizeof pending);
}
static void heading(const char *title,const char *footer) {
    auto &lcd=panel::lcd;
    lcd.fillScreen(panel::paper);
    lcd.setFont(&fonts::lgfxJapanGothic_16);
    panel::label(7,4,title,panel::green);
    lcd.drawFastHLine(7,24,225,panel::ink);
    panel::label(7,112,footer);
}
static void message(const char *a,const char *b="",const char *c="") {
    panel::label(7,32,a);
    panel::label(7,57,b);
    panel::label(7,82,c);
}
static void lines() {
    for(int i=0;i<4;i++) panel::label(7,31+i*18,panel::checkLines[i]);
}
// Paginate only results. A confirmation always fits in full on one screen.
static void answer() {
    char line[96]{};
    following=offset;
    for(int row=0;row<4 && response[following];row++) {
        size_t used=0;
        while(response[following]) {
            uint8_t c=response[following];
            unsigned len=c<128?1:c<224?2:3;
            if(used+len>=sizeof line) break;
            memcpy(line+used,response+following,len);
            line[used+len]=0;
            if(panel::lcd.textWidth(line)>222) { line[used]=0; break; }
            used+=len; following+=len;
        }
        panel::label(7,31+row*18,line);
    }
    panel::label(7,112,response[following]?"Enter 続き   Del 終了":"Enter 一覧   Del 終了");
}
static void show(Screen s) {
    screen=s;
    released=false;
    since=millis();
    char title[64];
    switch(s) {
        case MENU:
            snprintf(title,sizeof title,"Eve  声で作る   %u/%u",choice+1,2+book.used+book.online);
            if(!choice) {
                heading(title,"Enter 作る  N 次  Del 終了");
                message("＋ 合図を教える","通信なし・本体のみ",book.used?"Space で合図を使う":"短い言葉を覚えます");
            } else if(choice==1) {
                heading(title,"Enter 開く  N 次  Del 終了");
                message("＋ 日本語で依頼","Wi-Fi で音声認識",voicelink::provisioned()?"指示を本体に保存":"音声サービス未設定");
            } else if(cueSelected()) {
                snprintf(title,sizeof title,"合図 %u/%u  オフライン",choice-1,book.used);
                heading(title,"Enter 話す N 次 X 削除 Del");
                message(actionName(book.items[choice-2].action),"登録した合図で起動");
            } else {
                heading("日本語の指示  Wi-Fi","Enter 使う N 次 X 削除 Del");
                if(panel::fitRequest(instruction())) lines();
                else message("表示できません");
            }
            break;
        case PICK:
            heading("合図で何をしますか","N 変更  Enter 次へ  Del 戻る");
            message(actionName(pending.action),option>=3?"本体の Agent を開く":"時間になると通知","次に短い言葉を登録");
            break;
        case TEACH: case LISTEN:
            heading(s==TEACH?"合図を教えて下さい":"合図を話して下さい","Del 中止");
            message("いま話して下さい","短い一言を 1 回","約 3 秒で終了");
            break;
        case REVIEW_CUE:
            heading("合図を本体に保存","Enter 保存  Del 取消");
            message(actionName(pending.action),"声の特徴だけ保存","録音は残しません");
            break;
        case MATCHED:
            heading("この動作を始めますか","Enter 開始   Del 取消");
            message(actionName(book.items[choice-2].action),"本体の中で実行");
            break;
        case BEFORE:
            heading(executing?"材料を話して下さい":"作りたい係を話す","Enter 録音   Del 戻る");
            message("音声を Eve に送り","日本語にします","送る前に再確認");
            break;
        case SPEAK:
            heading("日本語でどうぞ","Enter 終了   Del 取消");
            message("録音中   8 秒以内","話し終えたら Enter","まだ送りません");
            break;
        case SEND:
            heading("Eve に音声を送る","Enter 送信   Del 取消");
            message("Wi-Fi で文字に変換","処理後に音を削除","今回は 1 回だけ");
            break;
        case WAITING_REPLY:
            heading(stopped?"中止処理中":"Eve  応答待ち",stopped?"終了を待っています":"Del 中止");
            message(stopped?"送信済みの場合あり":hearing?"日本語に変換中":"返事を作っています");
            break;
        case REVIEW_PROMPT: case REVIEW_INPUT:
            heading(s==REVIEW_PROMPT?"この指示で作りますか":"入力を確認",s==REVIEW_PROMPT?"Enter 本体保存   Del 取消":"Enter 指示を確認  Del 取消");
            lines();
            break;
        case REVIEW_TARGET:
            heading("この指示と入力を送る","Enter 送信・実行 Del 取消");
            lines();
            break;
        case REMOVE:
            heading("本体から削除しますか","Enter 削除  Del 取消");
            if(cueSelected()) message("合図の特徴と動作",actionName(book.items[choice-2].action));
            else if(panel::fitRequest(instruction())) lines();
            break;
        case SAVED_OK:
            heading("本体に保存しました","Enter 一覧   Del 終了");
            message(executing?"日本語の指示を保存":"声の合図を保存",executing?"使う時は Wi-Fi":"一覧で Space を押す");
            break;
        case ALERT:
            heading("Eve   声の Agent",locked?"Del 終了":"Enter 一覧   Del 終了");
            message(warning);
            break;
        case ANSWER: heading("Eve   結果",""); answer(); break;
        case EXITING: return;
    }
    panel::lcd.waitDisplay();
}
static void alert(const char *reason,bool fatal=false) {
    clearInput();
    locked=fatal;
    warning=reason;
    show(ALERT);
}
static void menu() {
    clearInput();
    stopped=executing=false;
    if(choice>=2+book.used+book.online) choice=0;
    show(MENU);
}
static void leave() {
    clearInput();
    explicit_bzero(&library,sizeof library);
    inbox::busy=false;
    panel::muteHold=false;
    panel::change(panel::HOME);
}
static void open() {
    if(inbox::busy || resident::isolating || sensing::active() || direct::active || waveEnabled()) {
        panel::change(panel::HOME,"通信や計測を確認");
        panel::notice=true;
        panel::noticeAt=millis();
        return;
    }
    panel::change(panel::VOICE);
    inbox::busy=true;
    choice=0;
    locked=false;
    if(!inbox::enabled || !library.load(inbox::prefs)) { alert("保存領域を確認",true); return; }
    menu();
}
static void pick() {
    pending=Entry{};
    if(option<3) pending.action.minutes=option==0?1:option==1?5:25;
    else pending.action.link(pocket::library.items[option-3]);
    show(PICK);
}
static void launch(const Action &a) {
    if(!pocket::library.load(inbox::prefs)) { alert("本体の設定を確認"); return; }
    int index=a.minutes?-1:a.find(pocket::library);
    if(!a.minutes && index<0) { alert("係が変更されました"); return; }
    const unsigned minutes=a.minutes;
    leave();
    panel::change(panel::POCKET);
    pocket::closing=false;
    if(index>=0) {
        pocket::selected=unsigned(index);
        pocket::page=pocket::SHELF;
        pocket::accept();
    } else {
        pocket::selected=0;
        pocket::draft=pocket::Rule{};
        pocket::draft.kind=pocket::REMIND;
        strcpy(pocket::draft.name,"Timer");
        snprintf(pocket::draft.condition,sizeof pocket::draft.condition,"%u",minutes);
        strcpy(pocket::draft.yes,"Time!");
        pocket::remaining=minutes*60;
        pocket::started=millis();
        pocket::show(pocket::COUNTING);
    }
}
static void commit(bool remove) {
    // After deletion both journal generations should agree on the removal.
    if(!library.commit(inbox::prefs) || (remove && !library.commit(inbox::prefs))) { alert("保存失敗 再起動を",true); return; }
    clearInput();
    if(remove) { choice=0; menu(); }
    else show(SAVED_OK);
}
static void detect(int *compose=nullptr) {
    if(!word.trim() || word.start+word.length>=word.count-1) { alert("短い声でもう一度"); return; }
    if(screen==TEACH) {
        for(unsigned i=0;i<book.used;i++)
            if(book.items[i].sound.distance(word)<=375) { alert("似た合図があります"); return; }
        if(!pending.sound.encode(word)) { alert("声を確認できません"); return; }
        clearSpeech();
        show(REVIEW_CUE);
    } else {
        int id=book.match(word);
        clearSpeech();
        if(compose) { *compose=id; return; }
        if(id<0 || (cueSelected() && int(choice-2)!=id)) { alert("一致しません"); return; }
        choice=unsigned(id)+2;
        show(MATCHED);
    }
}
static bool ready() {
    if(!voicelink::provisioned()) { alert("音声サービス未設定"); return false; }
    if(!inbox::prefs.current.ssid[0]) { alert("Wi-Fi 設定が必要"); return false; }
    if(resident::running()) { alert("A T C を止めて下さい"); return false; }
    return true;
}
static void record(Screen next) {
    if(next==SPEAK) {
        if(!ready()) return;
        audioCapacity=64000;
        audio=static_cast<uint8_t*>(malloc(audioCapacity));
        if(!audio) { alert("メモリ不足"); return; }
        encoder.reset();
    }
    clearSpeech();
    slot=blocks=0;
    if(!panel::mic.begin() || !panel::mic.record(panel::pcm[0],800,16000)) {
        panel::mic.end();
        alert("マイク起動失敗");
        return;
    }
    show(next);
}
static void capture(bool enter,bool del,int *compose=nullptr) {
    bool online=screen==SPEAK;
    if(del || millis()-since>(online?11000u:5500u)) {
        panel::mic.end();
        if(del) menu(); else alert("録音時間切れ");
        return;
    }
    if(online && enter) stopped=true;
    if(panel::mic.isRecording()) return;
    bool last=blocks+1>=(online?160u:64u);
    if(!last && !stopped && !panel::mic.record(panel::pcm[slot^1],800,16000)) {
        panel::mic.end();
        alert("録音できません");
        return;
    }
    if(online) encoder.push(panel::pcm[slot],800,audio+blocks*400);
    else { word.push(panel::pcm[slot]); word.push(panel::pcm[slot]+400); }
    ++blocks;
    slot^=1;
    if(!last && !stopped) return;
    panel::mic.end();
    if(!online) { detect(compose); return; }
    clearSpeech();
    if(!stopped) { alert("短く話して下さい"); return; }
    if(blocks<10) { alert("もう少し長く"); return; }
    stopped=false;
    // Copy to a shorter buffer only if there is room to wipe the original.
    const size_t used=blocks*400;
    if(used<audioCapacity) {
        uint8_t *shorter=static_cast<uint8_t*>(malloc(used));
        if(shorter) {
            memcpy(shorter,audio,used);
            clearAudio();
            audio=shorter;
            audioCapacity=used;
        }
    }
    show(SEND);
}
static void send(bool voice) {
    if(!ready()) return;
    if(!voicelink::start(voice?audio:nullptr,voice?blocks*400:0,instruction(),response)) {
        alert("送信を開始できません"); return;
    }
    hearing=voice;
    stopped=false;
    explicit_bzero(response,sizeof response);
    explicit_bzero(panel::checkLines,sizeof panel::checkLines);
    show(WAITING_REPLY);
}
static void receive(bool del) {
    if((del || millis()-since>=70000) && !stopped) {
        voicelink::cancel();
        stopped=true;
        show(WAITING_REPLY);
    }
    int code;
    if(!voicelink::finish(code,response)) return;
    clearAudio();
    if(stopped) { menu(); return; }
    if(code!=200) {
        alert(code==429?"今日の上限です":code==422?"短く話して下さい":
              code==401?"端末登録を確認":"通信できません");
        return;
    }
    if(!printableText(response,strnlen(response,sizeof response),!hearing)) { alert("表示できません"); return; }
    if(hearing) {
        if(!panel::fitRequest(response)) { alert("短く話して下さい"); return; }
        show(executing?REVIEW_INPUT:REVIEW_PROMPT);
    } else { offset=0; show(ANSWER); }
}
static void accept() {
    switch(screen) {
        case MENU:
            if(!choice) {
                if(book.used>=cues) { alert("合図は 3 件まで"); return; }
                if(!pocket::library.load(inbox::prefs)) { alert("本体の設定を確認"); return; }
                option=0;
                pick();
            } else if(cueSelected()) record(LISTEN);
            else {
                executing=promptSelected();
                if(!executing && book.online>=prompts) { alert("指示は 4 件まで"); return; }
                if(executing && !panel::fitRequest(instruction())) { alert("指示を表示できません"); return; }
                if(ready()) show(BEFORE);
            }
            break;
        case PICK: record(TEACH); break;
        case MATCHED: launch(book.items[choice-2].action); break;
        case REVIEW_CUE:
            book.items[book.used++]=pending;
            choice=book.used+1;
            commit(false);
            break;
        case BEFORE: record(SPEAK); break;
        case SEND: send(true); break;
        case REVIEW_INPUT:
            if(panel::fitRequest(instruction())) show(REVIEW_TARGET);
            else alert("指示を表示できません");
            break;
        case REVIEW_TARGET: send(false); break;
        case REVIEW_PROMPT:
            for(unsigned i=0;i<book.online;i++)
                if(!strcmp(book.instructions[i],response)) { alert("同じ指示があります"); return; }
            strcpy(book.instructions[book.online++],response);
            choice=1+book.used+book.online;
            executing=true;
            commit(false);
            break;
        case REMOVE:
            if(cueSelected()) {
                for(unsigned i=choice-2;i+1<book.used;i++) book.items[i]=book.items[i+1];
                book.items[--book.used]=Entry{};
            } else if(promptSelected()) {
                for(unsigned i=choice-2-book.used;i+1<book.online;i++)
                    memcpy(book.instructions[i],book.instructions[i+1],textBytes+1);
                memset(book.instructions[--book.online],0,textBytes+1);
            } else return;
            commit(true);
            break;
        case ANSWER: if(response[following]) { offset=following; show(ANSWER); } else menu(); break;
        case SAVED_OK: case ALERT: if(!locked) menu(); break;
        default: break;
    }
}
static void tick() {
    auto &kbd=M5Cardputer.Keyboard;
    const auto &keys=kbd.keysState();
    if(screen==EXITING) { if(!kbd.isPressed()) leave(); return; }
    bool one=released && kbd.isPressed()==1;
    bool enter=one && keys.enter,del=one && keys.del;
    released=!kbd.isPressed();
    if(screen==LISTEN || screen==TEACH || screen==SPEAK) { capture(enter,del); return; }
    if(screen==WAITING_REPLY) { receive(del); return; }
    if(millis()-since>=60000 || del) {
        if(del && screen!=MENU && screen!=SAVED_OK && screen!=ALERT && screen!=ANSWER) { menu(); return; }
        clearInput();
        if(kbd.isPressed()) screen=EXITING; else leave();
        return;
    }
    if(!one || locked) return;
    if(enter) accept();
    else if(kbd.isKeyPressed('n')) {
        if(screen==MENU) { choice=(choice+1)%(2+book.used+book.online); show(MENU); }
        else if(screen==PICK) { option=(option+1)%(3+pocket::library.count); pick(); }
    } else if(screen==MENU && keys.space && book.used) { choice=0; record(LISTEN); }
    else if(screen==MENU && kbd.isKeyPressed('x') && choice>=2) show(REMOVE);
}
}
