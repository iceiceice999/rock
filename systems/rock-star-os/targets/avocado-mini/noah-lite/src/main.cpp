#include <Arduino.h>
#include "store.h"
#include <driver/temp_sensor.h>
#include <soc/usb_serial_jtag_reg.h>
#include "job.h"

// NimBLE normally tries to format the entire settings partition when
// initialization fails. Refuse that recovery in both firmware profiles.
extern "C" esp_err_t __wrap_nvs_flash_erase(void) { return ESP_ERR_INVALID_STATE; }

static Store storage;
static Job job{};
static OfflineClock timing;
static bool healthy;
static const char *names[] = {"EMPTY", "WAITING", "DONE", "RELEASED", "STOPPED", "FAILED"};

static void pollSensor();
#include "inbox.h"
#include "agent.h"
static const char *poolLabel();
static const char *motionLabel();
namespace desk {
static bool visible();
static void paint();
static void keys();
}
namespace spoken { static void open(); static void tick(); }
namespace pocket { static void open(); static void tick(); }
namespace lesson { static void open(); static void tick(); static void select(unsigned index,bool edit); static void motion(); }
#include "panel.h"
#include "pocket_ui.h"
#include "share.h"
#include "direct.h"
static bool waveEnabled();
#include "sensing.h"
#include "hand.h"
static bool waveEnabled() { return hand::stage!=hand::OFF; }

#include "mini.h"
#include "work_runtime.h"
#include "voice_link.h"
#include "voice_ui.h"
#include "lesson_ui.h"

static void pollSensor() {
    // USB SOF counter stops on detach or bus suspend. Never infer cable removal from serial silence.
    uint32_t frame = mini::active ? resident::lastFrame : REG_READ(USB_SERIAL_JTAG_FRAM_NUM_REG) & 0x7ff;
    resident::tick(frame);
    if (timing.due(millis(), frame) && healthy && job.phase == WAITING) {
        uint32_t raw = 0;
        sample(job, temp_sensor_read_raw(&raw) == ESP_OK ? static_cast<int>(raw) : -1);
        healthy = storage.save(job);
    }
}

static void respond(char *line) {
    if((panel::mode==panel::VOICE || panel::mode==panel::LESSON) && strcmp(line,"EVE PING")) {
        Serial.println("EVE BUSY");
        return;
    }
    if (!strcmp(line,"MINI PORT")) { mini::report(true); return; }
    if (!strcmp(line,"MINI STATE")) { mini::report(); return; }
    if (!strcmp(line,"HAND STATE")) { hand::report(); return; }
    if (desk::receive(line)) return;
    if (sensing::receive(line)) return;
    if (direct::receive(line)) return;
    if (share::receive(line)) return;
    if (resident::receive(line)) return;
    if (resident::running() && !strncmp(line,"MII ",4) && strcmp(line,"MII STATE")) {
        Serial.println("MII LOCAL"); return;
    }
    if (inbox::receive(line)) { panel::dirty=true; return; }
    if (panel::receive(line)) return;
    char *space = strchr(line, ' ');
    if (!healthy || !space) {
        Serial.println("NOAH ERROR");
        return;
    }
    *space = 0;
#ifdef NOAH_USB_TEST
    if (!strcmp(line, "DETACH") && !strcmp(space + 1, job.id) && job.phase == WAITING) {
        REG_CLR_BIT(USB_SERIAL_JTAG_CONF0_REG, USB_SERIAL_JTAG_USB_PAD_ENABLE);
        uint32_t start = millis();
        while (millis() - start < 15000) {
            pollSensor();
            delay(5);
        }
        REG_SET_BIT(USB_SERIAL_JTAG_CONF0_REG, USB_SERIAL_JTAG_USB_PAD_ENABLE);
        return;
    }
#endif
    Job next = job;
    if (!command(next, line, space + 1)) {
        Serial.println("NOAH REJECT");
        return;
    }
    if (memcmp(&next, &job, sizeof(job))) {
        job = next;
        healthy = storage.save(job);
    }
    if (!healthy) {
        Serial.println("NOAH ERROR");
        return;
    }
    Serial.printf("NOAH %s %s", job.id, names[job.phase]);
    if (job.phase == DONE) {
        for (uint8_t value : job.samples) Serial.printf(" %u", value);
    }
    Serial.println();
}

void setup() {
    // Reclaim the internal PHY after a software restart out of USB host mode.
    mini_restore_serial();
    Serial.setRxBufferSize(4096);
    Serial.begin(115200);
    healthy = storage.restore(job);
    temp_sensor_config_t config = TSENS_CONFIG_DEFAULT();
    healthy = healthy && temp_sensor_set_config(config) == ESP_OK && temp_sensor_start() == ESP_OK;
    auto &timer=storage.team.live.timer;
    if (timer.test) timer=LocalFocus{};
    timer.last=millis();
    desk::afterBoot();
    inbox::begin();  // Restore the receipt before the first HOME paint.
    panel::begin();
    if (resident::running()) WiFi.mode(WIFI_OFF);
    timing.lastFrameAt = millis();
}

void loop() {
    if (mini::active) { pollSensor(); mini::tick(); delay(2); return; }
    static char line[224];
    static size_t used = 0;
    while (Serial.available()) {
        int c = Serial.read();
        if (c == '\n') {
            if (used && used < sizeof(line)) {
                line[used] = 0;
                respond(line);
                explicit_bzero(line,sizeof line);
            }
            used = 0;
        } else if (c < 32 || c == 127) {
            used = sizeof(line);
        } else if (used < sizeof(line)) {
            line[used++] = static_cast<char>(c);
        }
    }
    pollSensor();
    if (resident::dirty) { panel::dirty=true; resident::dirty=false; }
    if(!sensing::active() && !direct::active && !desk::fetching && inbox::tick(!resident::running() && panel::mode==panel::HOME && !panel::local.active)) panel::dirty=true;
    panel::tick();
    share::tick();
    direct::tick();
    sensing::tick();
    hand::tick();
    desk::tick();
    mini::enterIfRequested();
    delay(2);
}
