#include <cassert>
#include "../src/store.h"

int main() {
    memset(flash,0xff,sizeof flash);
    Job job{},loaded{};
    Store s;
    assert(s.restore(job));
    assert(command(job,"ARM","0123456789abcdef0123456789abcdef"));
    for (int n=0;n<8;++n) sample(job,80+n);
    assert(s.save(job));
    Store upgraded;
    assert(upgraded.restore(loaded) && !upgraded.agent.id);
    auto &a=upgraded.agent;
    a.id=123; a.running=true;
    a.live.add(-1,false);
    for (int i=0;i<10000;++i) a.live.add(70+i%2,i>=10);
    assert(a.snapshot() && !a.snapshot() && a.pending.sum==705000);
    assert(a.pending.low==70 && a.pending.high==71 && a.pending.offline==9990 && a.pending.errors==1);
    assert(upgraded.save(loaded));
    a.live.add(85,true);
    interruptWrite=true;
    assert(!upgraded.save(loaded));
    interruptWrite=false;
    Store back;
    assert(back.restore(loaded) && !memcmp(&job,&loaded,sizeof job));
    assert(back.agent.running && back.agent.pending.count==10000);
    assert(!back.agent.ack(124,1) && !back.agent.ack(123,2));
    back.agent.live.add(88,true);
    assert(back.agent.ack(123,1) && !back.agent.ack(123,1));
    assert(back.agent.snapshot() && back.agent.pending.sum==88 && back.agent.receipt==2);
    assert(back.save(job));
    Store finalBoot;
    assert(finalBoot.restore(loaded) && finalBoot.agent.receipt==2);
}
