#pragma once
#include <stdint.h>

struct Hold {
    uint32_t start = 0;
    bool down = false, fired = false;
    bool update(bool pressed, uint32_t now) {
        if (!pressed) { down = fired = false; return false; }
        if (!down) { down = true; start = now; }
        if (fired || now - start < 5000) return false;
        fired = true;
        return true;
    }
};
