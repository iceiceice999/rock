#pragma once
#include "word.h"

namespace hand {
enum Stage { OFF, CUE, LISTEN, WAIT, FEEDBACK };
static Stage stage;
static Wave wave;
static Word sample, current;
static bool learned;
static unsigned retries;
static unsigned wakes, matches, pauses, resumes, lastLength, volume, floorRms;
static int distance=999;
static uint32_t at, sampleAt;
static unsigned slot;
static bool held;
static void report() {
    Serial.printf("HAND %u %u %u %u %u %u %u %u %u %d %u %u %u\n",
        unsigned(stage),unsigned(learned),wakes,matches,pauses,resumes,
        lastLength,volume,floorRms,distance,unsigned(panel::local.paused),
        sensing::detector.score,sensing::detector.threshold);
}
static void wipe() {
    panel::mic.end();
    explicit_bzero(panel::pcm,sizeof panel::pcm);
    explicit_bzero(&current,sizeof current);
}
static void stop(const char *why) {
    if(stage==LISTEN) wipe();
    if(stage==CUE) panel::speaker.end();
    explicit_bzero(&sample,sizeof sample);
    learned=false; stage=OFF; retries=0;
    Serial.printf("HAND END %s\n",why);
    if(sensing::active()) sensing::stop();
    if(panel::mode==panel::HAND) panel::change(panel::HOME);
    snprintf(sensing::label,sizeof sensing::label,"W %s",why);
    panel::dirty=true;
    report();
}
static void cue() {
    panel::change(panel::HAND,learned?"Eve 起動":"声の見本を登録");
    stage=CUE; at=millis();
    if(panel::speaker.begin()) {
        panel::speaker.setVolume(90);
        panel::speaker.tone(1040,120);
    }
    report();
}
static void result() {
    bool ok=current.trim();
    lastLength=ok?current.length:0;
    volume=unsigned(current.peak); floorRms=unsigned(current.floorLevel);
    if(!learned) {
        if(!ok) { stop("NO VOICE"); return; }
        sample=current; learned=true;
        wipe();
        panel::change(panel::HOME);
        sensing::begin();
        if(!sensing::active()) { stop("NO WIFI"); return; }
        stage=WAIT; wave.clear(); report();
        return;
    }
    distance=ok?current.distance(sample):999;
    wipe();
    const char *text="声が一致しません";
    auto &timer=panel::local;
    if(!ok) text="声を確認できません";
    else if(distance<=385 && healthy && timer.active && !timer.test && sensing::phase==sensing::READY) {
        timer.toggle(millis());
        storage.team.changed=true;
        if(resident::save()) {
            ++matches;
            if(timer.paused) { ++pauses; text="タイマー 一時停止"; }
            else { ++resumes; text="タイマー 再開"; }
        } else text="保存失敗";
    }
    stage=FEEDBACK; at=millis();
    panel::change(panel::HAND,text);
    report();
}
static void tick() {
    bool w=M5Cardputer.Keyboard.isKeyPressed('w');
    bool press=w && !held;
    held=w;
    if(stage==OFF) {
        if(press && panel::mode==panel::HOME && !panel::hold.down && !inbox::busy &&
           !resident::isolating && !panel::local.test && healthy) {
            if(!panel::local.active) { stop("START T"); return; }
            wakes=matches=pauses=resumes=lastLength=volume=floorRms=0; distance=999;
            cue();
        }
        return;
    }
    if(press || M5Cardputer.Keyboard.keysState().del || !healthy ||
       (panel::mode!=panel::HOME && panel::mode!=panel::HAND)) { stop("OFF"); return; }
    if(learned && !sensing::active()) {
        if(sensing::phase!=sensing::ERROR_STOP || retries>=2) { stop("LINK OFF"); return; }
        if(stage==LISTEN) wipe();
        if(stage==CUE) panel::speaker.end();
        panel::change(panel::HOME);
        Serial.printf("HAND RETRY %s\n",sensing::label);
        ++retries; stage=WAIT; wave.clear(); sensing::begin();
        return;
    }
    uint32_t now=millis();
    if(stage==WAIT) {
        if(sensing::phase!=sensing::READY || panel::hold.down) { wave.clear(); return; }
        snprintf(sensing::label,sizeof sensing::label,"W Eve %s   #%u",wave.armed?"READY":"WAIT",wakes);
        if(sampleAt==sensing::window) return;
        sampleAt=sensing::window;
        auto &d=sensing::detector;
        if(wave.step(d.score,d.threshold,d.prior)) { ++wakes; cue(); }
    } else if(stage==CUE && now-at>=420) {
        panel::speaker.end();
        slot=0;
        if(!panel::mic.begin() || !panel::mic.record(panel::pcm[slot],800,16000)) {
            panel::mic.end(); stop("MIC ERROR"); return;
        }
        stage=LISTEN; at=millis();
        panel::change(panel::HAND,learned?"指示をどうぞ":"見本をどうぞ");
    } else if(stage==LISTEN) {
        if(now-at>5000) { stop("TIMEOUT"); return; }
        if(panel::mic.isRecording()) return;
        bool more=current.count+2<Word::capacity;
        if(more && !panel::mic.record(panel::pcm[slot^1],800,16000)) {stop("MIC ERROR");return;}
        current.push(panel::pcm[slot]);
        current.push(panel::pcm[slot]+400);
        slot^=1;
        if(!more) result();
    } else if(stage==FEEDBACK && now-at>4000) {
        wave.clear(); stage=WAIT; panel::change(panel::HOME);
    }
}
}
