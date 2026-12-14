#pragma once
#include "local_focus.h"

// Two additional built-in workers. Sensor keeps its original ID and delivery queue.
struct Progress {
    LocalFocus timer{};
    uint32_t focusTicks=0, focusAway=0;
    uint32_t checked=0, primes=0, largest=0, computeAway=0;
    bool computing=false;
    uint8_t pad[3]{};
    bool focusOn() const { return timer.active && !timer.paused && !timer.test; }

    static bool prime(uint32_t n) {
        if (n<2) return false;
        if (!(n%2)) return n==2;
        for (uint32_t i=3; i<=n/i; i+=2)
            if (!(n%i)) return false;
        return true;
    }
    void step(bool away) {
        if (focusOn() && focusTicks<UINT32_MAX) {
            ++focusTicks;
            if (away) ++focusAway;
        }
        if (!computing) return;
        // Check 32 candidates per tick, yielding to keys and serial between ticks.
        for (unsigned i=0;i<32 && checked<UINT32_MAX-1;++i) {
            uint32_t n=++checked+1;
            if (prime(n)) { ++primes; largest=n; }
            if (away) ++computeAway;
        }
        if (checked==UINT32_MAX-1) computing=false;
    }
};
struct Team {
    Progress live{}, pending{};
    uint32_t receipt=0, awayTicks=0;
    bool waiting=false, changed=false, registered=false;
    uint8_t pad=0;
    bool running() const { return live.computing || live.focusOn(); }
    void step(bool away) {
        if (!running()) return;
        live.step(away);
        if (away && awayTicks<UINT32_MAX) ++awayTicks;
    }
    bool snapshot() {
        if (waiting || !registered || (!changed && !awayTicks) || receipt==UINT32_MAX) return false;
        pending=live;
        ++receipt;
        waiting=true;
        changed=false;
        awayTicks=0;
        return true;
    }
    bool ack(uint32_t seq) {
        if (!waiting || seq!=receipt) return false;
        waiting=false;
        return true;
    }
};
