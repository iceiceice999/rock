// Actual firmware state machine, synthetic sound and isolated network boundary.
static void makeVoice(int16_t *samples,int block) {
    for(int j=0;j<800;++j) {
        float t=(j%400)*6.2831853f*(block<16?330:660)/16000.f;
        samples[j]=block>=8 && block<24?int16_t(1200*(sinf(t)+.6f*sinf(1.6f*t))):0;
    }
}
static void finishMic() { for(int j=0;j<66;j++) { now+=45; step(); } }
static void space() {
    M5Cardputer.Keyboard.value.space=true;
    step();
    M5Cardputer.Keyboard.value.space=false;
    step();
}
static void dictate() {
    using namespace spoken;
    assert(screen==BEFORE);
    enter(); assert(screen==SPEAK);
    for(int j=0;j<15;j++) { now+=45; step(); }
    step(true); step(true);
    assert(screen==SEND && audio && !voicelink::running);
    step();
}
static void checkSpoken() {
    using namespace spoken;
    memset(flash,0xff,sizeof flash);
    assert(inbox::prefs.begin());
    assert(inbox::prefs.wifi("network","private"));
    panel::ping=0;
    panel::change(panel::HOME);
    Serial.lines.clear();
    auto &mic=M5Cardputer.Mic;
    mic.canRecord=true;
    mic.generate=makeVoice;
    inbox::busy=true;
    type("u"); assert(panel::mode==panel::HOME && inbox::busy);
    inbox::busy=false;
    type("u");
    assert(panel::mode==panel::VOICE && screen==MENU && inbox::busy && !book.used);
    char askText[]="EVE ASK 信用しない";
    assert(panel::receive(askText) && panel::mode==panel::VOICE);
    type("n"); enter();
    assert(screen==ALERT && !mic.on && !audio && !voicelink::sends);
    enter(); type("n");
    assert(choice==0);
    enter(); assert(screen==PICK);
    enter(); finishMic();
    assert(screen==REVIEW_CUE && !mic.on && !book.used && !word.count);
    back(); assert(screen==MENU && !book.used);
    enter(); type("n"); enter(); finishMic();
    assert(screen==REVIEW_CUE);
    step(true); step(true);
    assert(screen==SAVED_OK && book.used==1 && book.items[0].action.minutes==5);
    step(); back();
    assert(panel::mode==panel::HOME && !inbox::busy && !voicelink::sends);
    library=Library{}; inbox::prefs=InboxStore{};
    assert(inbox::prefs.begin() && !strcmp(inbox::prefs.current.ssid,"network"));
    type("u"); space(); finishMic();
    assert(screen==MATCHED && panel::mode==panel::VOICE);
    back(); assert(panel::mode==panel::VOICE && screen==MENU);
    space(); finishMic(); assert(screen==MATCHED);
    enter();
    assert(panel::mode==panel::POCKET && pocket::page==pocket::COUNTING && pocket::remaining==300);
    back(); back();
    assert(panel::mode==panel::HOME && !voicelink::sends);
    type("u"); enter(); enter(); finishMic();
    assert(screen==ALERT && book.used==1);  // A near duplicate is not another shortcut.
    back();
    voicelink::allowed=true;
    type("u"); type("n"); enter(); dictate();
    back(); assert(!audio && !voicelink::sends && !book.online);
    enter(); dictate();
    step(true); step(true); step(true);
    assert(screen==REVIEW_PROMPT && !book.online && !audio && voicelink::sends==1);
    step(); back(); assert(!book.online && !voicelink::runs);
    enter(); dictate(); enter(); step();
    assert(screen==REVIEW_PROMPT && !book.online);
    enter(); assert(screen==SAVED_OK && book.online==1 && !voicelink::runs);
    back();
    library=Library{}; inbox::prefs=InboxStore{};
    assert(inbox::prefs.begin());
    type("u"); type("nnn");
    assert(promptSelected() && !strcmp(instruction(),"英語に翻訳する係を作って"));
    voicelink::recognized="おはよう";
    enter(); dictate(); enter(); step();
    assert(screen==REVIEW_INPUT && !voicelink::runs);
    step(true); step(true);
    assert(screen==REVIEW_TARGET && !voicelink::runs);
    step(); step(true);
    assert(voicelink::runs==1 && voicelink::sentInput=="おはよう" && voicelink::sentInstruction==instruction());
    step(); step();
    assert(screen==ANSWER && !strcmp(response,"Hello"));
    enter(); assert(!response[0]);
    type("x"); back(); assert(book.online==1);
    type("x"); enter(); assert(!book.online && book.used==1);
    for(int i=0;i<2;i++) {
        auto &mem=flash[i*4096+InboxStore::voiceAt];
        Book snapshot{};
        memcpy(&snapshot,&mem,sizeof snapshot);
        assert(snapshot.valid() && !snapshot.online);
    }
    type("n"); enter(); enter();
    for(unsigned i=0;i<161;i++) step();
    assert(screen==ALERT && !audio && !mic.on && voicelink::sends==3);
    enter(); enter(); dictate();
    voicelink::delayReply=true;
    step(true); // Network in flight
    assert(voicelink::running && inbox::busy);
    step(); back();
    assert(screen==WAITING_REPLY && audio && voicelink::stopped && inbox::busy);
    voicelink::delayReply=false;
    step(); step(); assert(screen==MENU && !audio && !book.online);
    voicelink::status=429;
    enter(); dictate(); enter(); step();
    assert(screen==ALERT && !book.online && !audio);
    voicelink::status=200;
    back(); type("u");
    type("nn"); type("x"); enter(); assert(!book.used);
    back();
    assert(panel::mode==panel::HOME && !inbox::busy);
    assert(!printableText("a\0b",3) && !printableText("\xf0\x9f\x8d\x85",4));
    assert(!printableText("\xed\xa0\x80",3) && !printableText("\xe2\x80\xae",3));
    assert(!printableText("  ",2) && !printableText("\xe3\x81",2));
    std::string full;
    for(int i=0;i<48;i++) full+="あ";
    assert(printableText(full.data(),full.size()));
    full+="あ";
    assert(!printableText(full.data(),full.size()));
    // A local command can open an existing custom rule, but cannot be
    // redirected to a replacement even when the name stays unchanged.
    assert(pocket::library.load(inbox::prefs));
    pocket::Rule r{};
    strcpy(r.name,"mail"); strcpy(r.condition,"urgent");
    strcpy(r.yes,"now"); strcpy(r.no,"later");
    assert(pocket::library.commit(inbox::prefs,0,&r));
    type("u"); enter(); type("nnn"); enter(); finishMic();
    assert(screen==REVIEW_CUE && !pending.action.minutes);
    enter(); back();
    type("u"); space(); finishMic();
    assert(screen==MATCHED);
    enter();
    assert(panel::mode==panel::POCKET && pocket::page==pocket::TRIAL_INPUT);
    reply("urgent request"); assert(!strcmp(pocket::result,"now"));
    back();
    strcpy(r.yes,"changed");
    assert(pocket::library.commit(inbox::prefs,0,&r));
    type("u"); space(); finishMic(); enter();
    assert(panel::mode==panel::VOICE && screen==ALERT);
    back();
    inbox::prefs.voice[42]^=1;
    type("u"); enter(); assert(screen==ALERT && locked);
    back();
    assert(inbox::prefs.begin());
    mic.canRecord=false;
    voicelink::allowed=false;
}
