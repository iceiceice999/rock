#pragma once
// The resident job shares the existing atomic Noah record, not Wi-Fi credentials.
namespace resident {
static Resident &a=storage.agent;
static uint32_t sampled, savedAt, frameAt, lastFrame;
static bool dirty, fault;
static bool save() {
    if (!healthy || !storage.save(job)) { healthy=false; fault=true; return false; }
    savedAt=millis();
    return true;
}
static bool toggle() {
    if (!healthy || inbox::busy) return false;
    if (!a.id) a.id=esp_random() | 1u;
    if (!a.running && !WiFi.mode(WIFI_OFF)) return false;
    a.running=!a.running;
    dirty=true;
    sampled=frameAt=millis();
    return save();
}
static void tick(uint32_t frame) {
    uint32_t now=millis();
    if (frame!=lastFrame) { frameAt=now; lastFrame=frame; }
    if (!healthy || !a.running || now-sampled<1000) return;
    sampled=now;
    uint32_t raw=0;
    bool away=now-frameAt>=1500;
    a.live.add(temp_sensor_read_raw(&raw)==ESP_OK?int(raw):-1,away);
    dirty=true;
    // Bound erase frequency; keep early checkpoints for short trips and resets.
    if (now-savedAt>=1800000 || (away && (a.live.offline==8 || a.live.offline==20))) save();
}
static bool receive(char *line) {
    if (strncmp(line,"LOCAL ",6)) return false;
    const char *cmd=line+6;
    if (!healthy) { Serial.println("LOCAL FAULT"); return true; }
    if (!strcmp(cmd,"START") || !strcmp(cmd,"STOP")) {
        if ((cmd[2]=='A')!=a.running && !toggle()) {
            Serial.println("LOCAL BUSY"); return true;
        }
    } else if (!strcmp(cmd,"PULL")) {
        if ((a.live.offline || !a.running || a.live.count>=1800) && a.snapshot() && !save()) {
            Serial.println("LOCAL FAULT"); return true;
        }
        if (a.pending.count) {
            const auto &p=a.pending;
            Serial.printf("RESULT %08lx %lu %lu %lu %llu %u %u %u %lu\n",
                (unsigned long)a.id,(unsigned long)a.receipt,(unsigned long)p.count,
                (unsigned long)p.offline,(unsigned long long)p.sum,p.low,p.high,p.last,(unsigned long)p.errors);
        }
        return true;
    } else if (!strncmp(cmd,"ACK ",4)) {
        char expected[40];
        snprintf(expected,sizeof expected,"ACK %08lx %lu",(unsigned long)a.id,(unsigned long)a.receipt);
        if (strcmp(cmd,expected) || !a.ack(a.id,a.receipt) || !save()) {
            Serial.println("LOCAL REJECT"); return true;
        }
    } else if (strcmp(cmd,"STATE")) return false;
    Serial.printf("LOCAL STATE %08lx %u %lu %lu %lu %u\n",(unsigned long)a.id,
        unsigned(a.running),(unsigned long)a.live.count,(unsigned long)a.live.offline,
        (unsigned long)a.receipt,unsigned(WiFi.getMode()!=WIFI_OFF));
    return true;
}
}
