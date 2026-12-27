#include "../src/lesson_japanese.h"
#include <assert.h>

static void expect(const char *text,const char *code,unsigned event=0,const char *label="") {
    lesson::Steps steps;
    if(!lesson::parse(text,steps)) {
        fprintf(stderr,"unexpected rejection of %s\n",text);
        assert(false);
    }
    assert(!strcmp(steps.code,code) && !strcmp(steps.label,label) && steps.trigger==event);
    assert(lesson::eventName(event)[0]);
    char trigger[19]={char('0'+event)};
    lesson::Steps restored;
    assert(restored.read(steps.code,steps.label,trigger));
}

static void reject(const char *text) {
    lesson::Steps steps;
    assert(steps.add('T',7));
    steps.trigger=2;
    strcpy(steps.label,"before");
    if(lesson::parse(text,steps)) {
        fprintf(stderr,"unexpected acceptance of %s\n",text);
        assert(false);
    }
    assert(!steps.count() && !steps.label[0] && !steps.trigger);
}

int main() {
    expect("25分集中して5分休憩","F025R005");
    expect("3分後にお茶と通知","T003",0,"お茶");
    expect("左に傾けたら5分タイマー","T005",1);
    expect("集中と言ったら25分計って","T025",0,"集中");
    expect("集中って言ったら、２５分測って","T025",0,"集中");
    expect("本体を左に傾けたら数えて","C000",1);
    expect("5秒後に知らせて","S005");
    expect("右に傾けたら、音を鳴らして","B000",2);
    expect("上辺を起こしたら数える","C000",3);
    expect("周囲に動きがあったら確認を待って","W000",4);
    expect("25分集中して5分休憩して音を鳴らして確認を待って","F025R005B000W000");
    expect("「お茶」と言ったら、三分計ってください。","T003",0,"お茶");
    expect("１分後に『お昼ごはん』と通知して！","T001",0,"お昼ごはん");
    expect("　２５ 分間 集中して、 そのあと、五分休憩してください。","F025R005");
    expect("二十五分集中して、五分休憩。","F025R005");
    expect("百二十五秒後に音を鳴らして","S125B000");
    expect("十秒後に教えて","S010");
    expect("右に傾けると、集中二十五分、休憩５分","F025R005",2);
    expect("本体を起こしたら、九百九十九分のタイマーをセットして","T999",3);
    expect("周りに動きがあったら、音を鳴らして数えて、次に確認を待って","B000C000W000",4);
    expect("1時間半集中して，３分半はかって","F090S210");
    expect("３分後にアイスティーと知らせて","T003",0,"アイスティー");
    expect("focusといったら20分集中して","F020",0,"focus");
    expect("25分集中して5分休憩する係を作ってください。","F025R005");
    expect("3分後にお茶と知らせるエージェントを作って","T003",0,"お茶");
    expect("右に傾けたら数えるAgentを作って","C000",2);
    expect("10分のタイマーを作って","T010");
    expect("３分タイマー、５秒後に通知して、確認待ち、カウントする","T003S005W000C000");

    const char *invalid[]={
        "", "  ", "　", "0分", "零分", "000秒", "一千分", "1000秒", "１０００分",
        "1 2分", "一二分", "十十分", "二百百分", "２.５分", "3〜5分", "-3分",
        "17時間", "17分半", "三分五秒", "5秒集中", "1秒休憩", "45", "分だけ",
        "5分後に", "5分後にお茶", "3分後に「」と通知", "3分後にコーヒータイムと通知",
        "3分間後に通知", "1時間間", "3分後に知らせる係を作ってから送って",
        "3分後にお茶 と通知して、5分後に紅茶と通知", "音を鳴らさないで",
        "5分タイマーをかけないで", "集中しないで5分", "5分後にお茶と通知しないで",
        "左に傾けたら右に傾けたら音", "しないでと言ったら1分", "左に傾けたら",
        "3分か5分", "3分5分", "5分または10分", "5分ごとに通知", "5分、",
        "25分集中して5分休憩して音を鳴らして確認を待って数えて",
        "1秒、2秒、3秒、4秒後に音を鳴らしてお茶と通知",
        "数えて、その後", "1分タイマー、注文して", "五分集中。メールを送って",
        "ラジオをつけて3分計って", "25分集中して明日の朝掃除して", "止めて、5分タイマー",
        "あいうえおかきと言ったら5秒", "5分後に確認を待たないで",
        "5分後にお茶と通知\n", "3分\xe3\x81", "\xff", "3分\xe2\x80\xae",
        "1234567890123456789012345678901234567890123456789"
    };
    for(auto bad:invalid) reject(bad);
    reject(nullptr);
    for(unsigned i=1;i<=999;i++) {
        char text[40],code[6];
        snprintf(text,sizeof text,"%u秒後に知らせて",i);
        snprintf(code,sizeof code,"S%03u",i);
        expect(text,code);
    }
    puts("Japanese local steps, trigger, label, 1..999, malformed and unsupported input OK");
}
