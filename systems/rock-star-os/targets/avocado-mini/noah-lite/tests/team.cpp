#include <cassert>
#include "../src/store.h"
int main() {
    memset(flash,0xff,sizeof flash);
    Job job{};
    Store before;
    assert(before.restore(job));
    before.agent.id=42;
    before.agent.running=true;
    before.agent.live.add(80,true);
    assert(before.save(job));
    Store s;
    assert(s.restore(job) && !s.team.registered && s.agent.live.count==1);
    auto &t=s.team;
    t.registered=true;
    t.live.timer.start(0);
    t.live.computing=true;
    for(unsigned i=1;i<=10;i++) { t.live.timer.tick(i*1000); t.step(true); }
    assert(t.live.checked==320 && t.live.primes==66 && t.live.largest==317);
    assert(t.live.focusAway==10 && t.live.computeAway==320);
    t.live.timer.toggle(10000);
    t.step(true);
    assert(t.live.focusTicks==10 && t.live.checked==352);
    t.live.timer.toggle(12000);
    t.live.computing=false;
    t.step(true);
    assert(t.live.focusTicks==11 && t.live.checked==352);
    assert(t.snapshot() && s.save(job));
    t.step(true);
    assert(!t.snapshot() && t.pending.focusTicks==11 && t.live.focusTicks==12);
    interruptWrite=true;
    assert(!s.save(job));
    interruptWrite=false;
    Store boot;
    assert(boot.restore(job) && boot.agent.live.count==1);
    assert(boot.team.live.timer.left==1490000 && !boot.team.live.computing);
    assert(boot.team.waiting && !boot.team.ack(2) && boot.team.ack(1));
    assert(!boot.team.snapshot());
    boot.team.live.computing=true;
    boot.team.step(true);
    assert(boot.team.live.checked==384 && boot.team.snapshot() && boot.team.receipt==2);
}
