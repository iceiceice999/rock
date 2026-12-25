#pragma once
#include <stdint.h>

struct Approval {
    enum Result { WAIT, ALLOW, DENY, EXPIRE };
    bool ready = false;
    bool pressed = false;
    uint32_t downAt = 0;

    // A key held across a screen change cannot grant consent. A short press
    // must be released, so the five second voice gesture never authorizes.
    Result update(uint32_t age, bool online, bool enter, bool reject, uint32_t timeout = 45000) {
        if (!online || age >= timeout) return EXPIRE;
        if (reject) return DENY;
        if (!ready) {
            ready = age >= 350 && !enter;
        } else if (enter && !pressed) {
            pressed = true;
            downAt = age;
        } else if (!enter && pressed) {
            pressed = false;
            if (age - downAt < 1500) return ALLOW;
        }
        return WAIT;
    }
};
