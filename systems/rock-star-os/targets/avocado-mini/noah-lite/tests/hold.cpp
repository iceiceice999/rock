#include <initializer_list>
#include "../src/hold.h"
#include <cassert>
int main() {
    Hold h;
    for (uint32_t t : { 0u, UINT32_MAX-3000u }) {
        assert(!h.update(true,t));
        assert(!h.update(true,t+4999));
        assert(!h.update(false,t+5000));
        assert(!h.update(true,t+5100));
        assert(h.update(true,t+10100));
        assert(!h.update(true,t+20100));
        assert(!h.update(false,t+20101));
    }
}
