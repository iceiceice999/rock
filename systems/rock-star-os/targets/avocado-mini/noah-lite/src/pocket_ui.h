#pragma once
#include "pocket_agent.h"

// Full-screen editor on the Cardputer. No USB commands can supply keystrokes or commit a draft.
namespace pocket {
enum Page { SHELF, CHOOSE, NAME, CONDITION, YES, NO, REVIEW, ERASE, SAVED_RULE,
            TRIAL_INPUT, RESULT, COUNTING, DAMAGED };
static Library library;
static Rule draft;
static Page page;
static unsigned selected;
static bool released,closing;
static uint32_t touched,started,remaining;
static char input[width+1],result[2*width+1];
static const char *hint;
static const char *kindName(Kind kind) {
    static const char *names[]={"言葉で振り分け","数で振り分け","最初の語を置換","指定時間後に通知","覚えた手順"};
    return names[kind];
}
static const char *conditionLabel(Kind kind) {
    static const char *labels[]={"含む語","以上","検索","分後"};
    return labels[kind];
}
static char *field() {
    switch(page) {
        case NAME: return draft.name;
        case CONDITION: return draft.condition;
        case YES: return draft.yes;
        case NO: return draft.no;
        case TRIAL_INPUT: return input;
        default: return nullptr;
    }
}
static void row(int y,const char *caption,const char *value) {
    panel::label(8,y,caption,panel::green);
    panel::label(70,y,value);
}
static void draw() {
    using panel::label;
    auto &lcd=panel::lcd;
    lcd.fillScreen(panel::paper);
    lcd.setFont(&fonts::lgfxJapanGothic_16);
    const char *footer="Enter 次へ  Del 戻る";
    char header[64];
    snprintf(header,sizeof header,"Eve   本体の Agent   %u/%u",library.count,capacity);
    switch(page) {
        case SHELF:
            if(selected==library.count) {
                label(8,38,"＋ 新しく作る",panel::green);
                label(8,68,"通信なし・本体に保存");
                footer=library.count?"Enter 作成  N 次  Del 終了":"Enter 作成  Del 終了";
            } else {
                const auto &rule=library.items[selected];
                label(8,29,rule.name,panel::green);
                label(8,47,kindName(rule.kind));
                if(rule.kind==ROUTINE) row(65,"合図",lesson::eventName(rule.no[0]-'0'));
                else row(65,conditionLabel(rule.kind),rule.condition);
                label(8,84,"E 編集   X 削除");
                footer="Enter 使う  N 次  Del 終了";
            }
            break;
        case CHOOSE:
            label(8,32,"何を任せますか");
            label(8,57,kindName(draft.kind),panel::green);
            label(8,81,"N で種類を変更");
            break;
        case NAME: case CONDITION: case YES: case NO: case TRIAL_INPUT: {
            const char *title=page==NAME?"名前を入力":page==TRIAL_INPUT?(draft.kind==AT_LEAST?"判定する整数":"調べる文"):
                page==NO?"それ以外の返事":page==YES?(draft.kind==REMIND?"通知する言葉":draft.kind==REPLACE?"置換後の言葉":"当てはまる時の返事"):
                draft.kind==REMIND?"何分後？ 1〜1440":draft.kind==AT_LEAST?"いくつ以上？":draft.kind==REPLACE?"置き換える語":"含まれる語";
            label(8,31,title);
            label(8,54,field(),panel::green);
            label(8,80,hint?hint:page==NAME?"半角英数など 12文字まで":
                  ((page==CONDITION||page==TRIAL_INPUT)&&draft.kind==AT_LEAST)?"0〜999999999":"半角英数など 18文字まで",
                  hint?panel::orange:panel::ink);
            footer="Enter 次へ  Del 消す/戻る";
            break;
        }
        case REVIEW:
            snprintf(header,sizeof header,"%s  %s",selected==library.count?"作成":"更新",draft.name);
            label(8,27,kindName(draft.kind));
            row(46,conditionLabel(draft.kind),draft.condition);
            row(65,draft.kind==REMIND?"通知":draft.kind==REPLACE?"置換":"該当",draft.yes);
            if(draft.branches()) row(84,"他",draft.no);
            footer="Enter 保存  Del 取消";
            break;
        case ERASE:
            label(8,39,draft.name);
            label(8,70,"本体から消しますか",panel::orange);
            footer="Enter 削除  Del 取消";
            break;
        case SAVED_RULE:
            label(8,36,"本体に保存しました",panel::green);
            label(8,64,draft.name);
            footer="Enter 一覧へ  Del 終了";
            break;
        case COUNTING:
            label(8,31,draft.name);
            snprintf(header,sizeof header,"残り %lu 分 %02lu 秒",
                     (unsigned long)(remaining/60),(unsigned long)(remaining%60));
            label(8,61,draft.yes,panel::green);
            footer="Del 中止";
            break;
        case RESULT: {
            char first[width+1]{};
            memcpy(first,result,width);
            label(8,30,draft.name);
            label(8,54,first,panel::green);
            if(strlen(result)>width) label(8,75,result+width,panel::green);
            footer="Enter 一覧へ  Del 終了";
            break;
        }
        case DAMAGED:
            label(8,36,"保存を確認できません",panel::orange);
            label(8,65,"再起動して確認");
            footer="Del 終了";
            break;
    }
    label(8,4,header);
    lcd.drawFastHLine(8,23,224,panel::ink);
    label(8,111,footer);
    lcd.waitDisplay();
}
static void show(Page next) {
    page=next;
    released=false;
    touched=millis();
    hint=nullptr;
    draw();
}
static void close() {
    // Do not let a held Del reach the timer or other HOME shortcuts.
    closing=M5Cardputer.Keyboard.isPressed()!=0;
    if(closing) return;
    draft=Rule{};
    memset(input,0,sizeof input);
    memset(result,0,sizeof result);
    panel::muteHold=false;
    panel::change(panel::HOME);
}
static void open() {
    panel::change(panel::POCKET);
    closing=false;
    selected=0;
    show(inbox::enabled && inbox::prefs.part && library.load(inbox::prefs) ? SHELF : DAMAGED);
}
static void save(bool remove) {
    if((!remove && !draft.valid()) || !library.commit(inbox::prefs,selected,remove?nullptr:&draft)) {
        show(DAMAGED);
    } else if(remove) {
        selected=0;
        show(SHELF);
    } else show(SAVED_RULE);
}
static void accept() {
    switch(page) {
        case SHELF:
            if(selected==library.count) {
                draft=Rule{};
                show(CHOOSE);
            } else {
                draft=library.items[selected];
                if(draft.kind==ROUTINE) { lesson::select(selected,false); return; }
                if(draft.kind==REMIND) {
                    uint32_t minutes=0;
                    number(draft.condition,minutes);
                    started=millis();
                    remaining=minutes*60;
                    show(COUNTING);
                } else {
                    input[0]=0;
                    show(TRIAL_INPUT);
                }
            }
            break;
        case CHOOSE: show(NAME); break;
        case NAME:
            if(!printable(draft.name)) hint="名前を確認して下さい";
            else if(library.duplicate(draft.name,selected)) hint="同じ名前があります";
            else show(CONDITION);
            break;
        case CONDITION:
            if(!draft.validCondition()) hint="条件を確認して下さい";
            else show(YES);
            break;
        case YES:
            if(!printable(draft.yes)) hint="言葉を確認して下さい";
            else show(draft.branches()?NO:REVIEW);
            break;
        case NO:
            if(!printable(draft.no)) hint="言葉を確認して下さい";
            else show(REVIEW);
            break;
        case REVIEW: save(false); break;
        case ERASE: save(true); break;
        case SAVED_RULE: case RESULT: show(SHELF); break;
        case TRIAL_INPUT:
            if(!draft.apply(input,result)) hint="入力を確認して下さい";
            else show(RESULT);
            break;
        default: break;
    }
}
static void tick() {
    auto &keyboard=M5Cardputer.Keyboard;
    if(closing) { close(); return; }
    const auto &keys=keyboard.keysState();
    const uint32_t now=millis();
    if(page==COUNTING) {
        uint32_t minutes=0;
        number(draft.condition,minutes);
        const uint32_t spent=(now-started)/1000;
        if(spent>=minutes*60) {
            strcpy(result,draft.yes);
            show(RESULT);
            if(panel::speaker.begin()) {
                panel::speaker.setVolume(80);
                panel::localTone=true;
                panel::speaker.tone(990,250);
            }
            return;
        }
        if(remaining!=minutes*60-spent) {
            remaining=minutes*60-spent;
            draw();
        }
    } else if(now-touched>=60000) {
        close();
        return;
    }
    // A new page or keystroke only accepts another press after a full release.
    if(!keyboard.isPressed()) { released=true; return; }
    if(!released) return;
    released=false;
    touched=now;
    hint=nullptr;
    if(keys.del) {
        char *text=field();
        if(text && *text) { text[strlen(text)-1]=0; draw(); }
        else if(page==SHELF || page==RESULT || page==SAVED_RULE || page==DAMAGED) close();
        else show(SHELF);
    } else if(keys.enter && keyboard.isPressed()==1) {
        accept();
        if(hint) draw();
    } else if(char *text=field()) {
        const size_t n=strlen(text),limit=page==NAME?sizeof draft.name-1:width;
        char c=keys.space?' ':keys.word.size()==1?keys.word[0]:0;
        if(c<32 || c>126) { released=true; return; }
        if(n>=limit) hint="これ以上入りません";
        else if(n || c!=' ') { text[n]=c; text[n+1]=0; }
        draw();
    } else if(page==SHELF) {
        if(keyboard.isKeyPressed('n')) {
            selected=(selected+1)%(library.count+(library.count<capacity));
            show(SHELF);
        } else if(selected<library.count) {
            draft=library.items[selected];
            if(keyboard.isKeyPressed('x')) show(ERASE);
            else if(keyboard.isKeyPressed('e')) {
                if(draft.kind==ROUTINE) lesson::select(selected,true);
                else show(CHOOSE);
            }
        }
    } else if(page==CHOOSE && keyboard.isKeyPressed('n')) {
        draft.kind=Kind((draft.kind+1)%4);
        memset(draft.condition,0,sizeof draft.condition);
        memset(draft.yes,0,sizeof draft.yes);
        memset(draft.no,0,sizeof draft.no);
        show(CHOOSE);
    }
}
}
