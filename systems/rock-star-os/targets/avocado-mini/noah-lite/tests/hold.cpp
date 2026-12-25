#include <initializer_list>
#include "../src/hold.h"
#include "../src/taps.h"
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

    // Five presses open Eve once. Every start is also tried across the clock wrap.
    auto tap = [](Taps &p, uint32_t t, bool allowed = true) {
        bool fired = p.update(true,allowed,t);
        assert(!p.update(true,allowed,t+20));   // still held: not another press
        assert(!p.update(false,allowed,t+40));
        return fired;
    };
    for (uint32_t t : { 0u, UINT32_MAX-1000u }) {
        Taps four;
        for (unsigned i=0;i<4;i++) assert(!tap(four,t+i*300));
        assert(!four.update(false,true,t+9000));
        Taps five;
        unsigned fired=0;
        for (unsigned i=0;i<5;i++) fired+=tap(five,t+i*300);
        assert(fired==1);
        for (unsigned i=5;i<9;i++) assert(!tap(five,t+i*300));  // the count starts again
        assert(tap(five,t+9*300));
        Taps edge;
        for (unsigned i=0;i<4;i++) assert(!tap(edge,t+i*750));
        assert(tap(edge,t+3000));
        Taps slow;
        for (unsigned i=0;i<20;i++) assert(!tap(slow,t+i*751));
        // The window slides: the last four slow presses and one quick one are within it.
        assert(tap(slow,t+19*751+100));
        Taps consent;
        for (unsigned i=0;i<10;i++) assert(!tap(consent,t+i*200,false));
        // Presses on the approval screen are not carried over to the home screen.
        for (unsigned i=0;i<4;i++) assert(!tap(consent,t+2000+i*200));
        assert(!tap(consent,t+2800,false));
        for (unsigned i=0;i<4;i++) assert(!tap(consent,t+3000+i*200));
        assert(tap(consent,t+3800));
        // A key held while the approval screen closes is not a press.
        Taps held;
        assert(!held.update(true,false,t));
        assert(!held.update(true,true,t+10));
        assert(held.count==0);
    }
}
