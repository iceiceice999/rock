#pragma once
#include <stdint.h>

// Five separate Enter presses within three seconds (candidate). Counted only where allowed:
// a press on any other screen (approval, confirmation) clears the count.
struct Taps {
    static constexpr unsigned need = 5;
    static constexpr uint32_t window = 3000;
    uint32_t at[need] = {};
    unsigned count = 0;
    bool wasDown = false;
    bool update(bool pressed, bool allowed, uint32_t now) {
        const bool edge = pressed && !wasDown;
        wasDown = pressed;
        if (!allowed) { count = 0; return false; }
        if (!edge) return false;
        if (count == need) {
            for (unsigned i = 1; i < need; i++) at[i-1] = at[i];
            --count;
        }
        at[count++] = now;
        if (count < need || now - at[0] > window) return false;
        count = 0;
        return true;
    }
};
