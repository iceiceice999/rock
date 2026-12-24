#include <cassert>
#include "../src/local_focus.h"
int main() {
    LocalFocus f;
    assert(!f.tick(55));
    uint32_t t=UINT32_MAX-500;
    f.toggle(t);
    assert(!f.tick(t+1000) && f.left==LocalFocus::work-1000);
    f.toggle(t+1000);
    assert(!f.tick(t+30000) && f.paused);
    f.toggle(t+30000);
    t+=29000+LocalFocus::work;
    assert(f.tick(t) && f.resting && f.rounds==1);
    assert(f.tick(t+LocalFocus::rest) && !f.resting && f.left==LocalFocus::work);
    assert(f.tick(t+LocalFocus::rest+3*(LocalFocus::work+LocalFocus::rest)+50));
    assert(f.rounds==4 && !f.resting && f.left==LocalFocus::work-50);
    f.start(100,true);
    assert(!f.tick(5099) && f.tick(5100) && !f.active && !f.tick(5101));
}
