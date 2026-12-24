#pragma once
#include <stdint.h>

// One bounded local job. No network, flash writes, or dependence on USB time.
struct LocalFocus {
    static constexpr uint32_t work = 25*60000, rest = 5*60000;
    bool active=false, paused=false, resting=false, test=false;
    uint32_t last=0, left=0, rounds=0;

    void start(uint32_t now, bool demo=false) {
        *this=LocalFocus{};
        active=true; test=demo; last=now; left=demo?5000:work;
    }
    bool tick(uint32_t now) {
        if (!active || paused) return false;
        uint32_t elapsed=now-last;
        last=now;
        if (elapsed<left) { left-=elapsed; return false; }
        if (test) { active=false; left=0; return true; }
        // Carry over late ticks, but never play a backlog of notifications.
        elapsed-=left;
        if (!resting) ++rounds;
        resting=!resting;
        rounds+=elapsed/(work+rest);
        elapsed%=work+rest;
        left=resting?rest:work;
        if (elapsed>=left) {
            elapsed-=left;
            if (!resting) ++rounds;
            resting=!resting;
            left=resting?rest:work;
        }
        left-=elapsed;
        return true;
    }
    void toggle(uint32_t now) {
        if (!active) start(now);
        else { tick(now); paused=!paused; last=now; }
    }
};
