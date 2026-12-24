#pragma once
#include <stdint.h>

struct Stats {
    uint64_t sum;
    uint32_t count, offline, errors;
    uint8_t low, high, last, pad;
    void add(int raw, bool detached) {
        if (raw<0 || raw>255) { if (errors<UINT32_MAX) ++errors; return; }
        if (count==UINT32_MAX) return;
        if (!count || raw<low) low=raw;
        if (!count || raw>high) high=raw;
        last=raw;
        sum+=raw;
        ++count;
        if (detached) ++offline;
    }
};
struct Resident {
    Stats live, pending;
    uint32_t id, receipt;
    bool running;
    uint8_t pad[3];

    bool snapshot() {
        if (!id || pending.count || !live.count || receipt==UINT32_MAX) return false;
        pending=live;
        live={};
        ++receipt;
        return true;
    }
    bool ack(uint32_t key, uint32_t number) {
        if (!id || key!=id || number!=receipt || !pending.count) return false;
        pending={};
        return true;
    }
};
