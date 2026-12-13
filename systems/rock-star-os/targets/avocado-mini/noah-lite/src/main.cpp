#include <Arduino.h>
#include <Preferences.h>
#include <driver/temp_sensor.h>
#include <soc/usb_serial_jtag_reg.h>
#include "job.h"

static Preferences storage;
static Job job{};
static OfflineClock timing;
static bool healthy;
static const char *names[] = {"EMPTY", "WAITING", "DONE", "RELEASED", "STOPPED", "FAILED"};

static void persist() {
    healthy = storage.putBytes("job1", &job, sizeof(job)) == sizeof(job);
}

static void respond(char *line) {
    char *space = strchr(line, ' ');
    if (!healthy || !space) {
        Serial.println("NOAH ERROR");
        return;
    }
    *space = 0;
    Job next = job;
    if (!command(next, line, space + 1)) {
        Serial.println("NOAH REJECT");
        return;
    }
    if (memcmp(&next, &job, sizeof(job))) {
        job = next;
        persist();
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
    Serial.begin(115200);
    healthy = storage.begin("noah-lite", false);
    if (healthy && storage.isKey("job1")) {
        healthy = storage.getBytes("job1", &job, sizeof(job)) == sizeof(job)
            && job.id[32] == 0 && validId(job.id) && job.phase <= FAILED
            && job.count <= 8 && (job.phase != WAITING || job.count < 8)
            && (job.phase != DONE || job.count == 8);
    }
    temp_sensor_config_t config = TSENS_CONFIG_DEFAULT();
    healthy = healthy && temp_sensor_set_config(config) == ESP_OK && temp_sensor_start() == ESP_OK;
    timing.lastFrameAt = millis();
}

void loop() {
    static char line[48];
    static size_t used = 0;
    while (Serial.available()) {
        int c = Serial.read();
        if (c == '\n') {
            if (used && used < sizeof(line)) {
                line[used] = 0;
                respond(line);
            }
            used = 0;
        } else if (c < 32 || c > 126) {
            used = sizeof(line);
        } else if (used < sizeof(line)) {
            line[used++] = static_cast<char>(c);
        }
    }
    // USB SOF counter stops on detach or bus suspend. Never infer cable removal from serial silence.
    uint32_t frame = REG_READ(USB_SERIAL_JTAG_FRAM_NUM_REG) & 0x7ff;
    if (timing.due(millis(), frame) && healthy && job.phase == WAITING) {
        uint32_t raw = 0;
        sample(job, temp_sensor_read_raw(&raw) == ESP_OK ? static_cast<int>(raw) : -1);
        persist();
    }
    delay(5);
}
