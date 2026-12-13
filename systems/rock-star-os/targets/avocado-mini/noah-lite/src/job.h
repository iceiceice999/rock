#pragma once
#include <stdint.h>
#include <string.h>

enum Phase : uint8_t { EMPTY, WAITING, DONE, RELEASED, STOPPED, FAILED };
struct Job {
    char id[33];
    Phase phase;
    uint8_t samples[8];
    uint8_t count;
};

inline bool validId(const char *id) {
    return strlen(id) == 32 && strspn(id, "0123456789abcdef") == 32;
}

// Keep the last ID even after delivery so a lost acknowledgement is harmless.
inline bool command(Job &job, const char *op, const char *id) {
    if (!validId(id)) return false;
    if (strcmp(job.id, id) != 0) {
        if (strcmp(op, "ARM") || (job.phase != EMPTY && job.phase != RELEASED)) return false;
        job = {};
        memcpy(job.id, id, 33);
        job.phase = WAITING;
        return true;
    }
    if (!strcmp(op, "STOP") && job.phase == WAITING) job.phase = STOPPED;
    if (!strcmp(op, "ACK") && (job.phase == DONE || job.phase == STOPPED || job.phase == FAILED))
        job.phase = RELEASED;
    return !strcmp(op, "GET") || !strcmp(op, "STOP") || !strcmp(op, "ACK") || !strcmp(op, "ARM");
}

struct OfflineClock {
    uint32_t lastFrameAt = 0;
    uint32_t lastSampleAt = 0;
    uint32_t frame = 0;
    bool due(uint32_t now, uint32_t currentFrame) {
        if (currentFrame != frame) {
            frame = currentFrame;
            lastFrameAt = now;
        }
        if (now - lastFrameAt < 1500 || now - lastSampleAt < 1000) return false;
        lastSampleAt = now;
        return true;
    }
};

inline void sample(Job &job, int raw) {
    if (job.phase != WAITING) return;
    if (raw < 0 || raw > 255) {
        job.phase = FAILED;
        return;
    }
    job.samples[job.count++] = static_cast<uint8_t>(raw);
    if (job.count == sizeof(job.samples)) job.phase = DONE;
}
