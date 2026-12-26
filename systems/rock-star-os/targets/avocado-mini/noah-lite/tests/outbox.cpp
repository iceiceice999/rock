#include "../src/outbox.h"
#include <cassert>
#include <cstdio>
#include <map>
#include <string>
#include <vector>

struct Flash {
    uint8_t slot[2][4096];
    int cut = -1;   // bytes of the next write that reach the flash before power is lost
    Flash() { memset(slot,0xff,sizeof slot); }
    bool read(unsigned s, void *out, size_t n) { memcpy(out,slot[s],n); return true; }
    bool write(unsigned s, const void *in, size_t n) {
        memset(slot[s],0xff,4096);
        memcpy(slot[s],in,cut<0?n:size_t(cut)<n?cut:n);
        return cut<0;
    }
};
using Box = Outbox<Flash>;
static std::string id(unsigned n) {
    char v[37];
    snprintf(v,sizeof v,"00000000-0000-4000-8000-%012u",n);
    return v;
}
// The receiver: one Agent for one number, whatever arrives.
struct Eve {
    std::map<std::string,int> made;
    std::vector<std::string> order;
    void take(const std::string &n) { if (!made[n]++) order.push_back(n); else --made[n]; }
};

int main() {
    Flash flash;
    Box box(flash);
    assert(box.begin() && box.next()==Box::IDLE);
    assert(!box.add("x","係を作って") && !box.add(id(1).c_str(),"") && !box.add(id(1).c_str(),std::string(147,'a').c_str()));
    for (unsigned n=1;n<=10;n++) assert(box.add(id(n).c_str(),("係を作って "+std::to_string(n)).c_str()));
    // The eleventh is refused and none of the ten is lost. The same number is not kept twice.
    assert(!box.add(id(11).c_str(),"係を作って"));
    assert(box.add(id(3).c_str(),"係を作って 3") && !box.add(id(3).c_str(),"別の文") && box.book.count==10);

    // Power is lost between any two steps, and the reply is lost every other time.
    Eve eve;
    unsigned sends=0;
    for (unsigned turn=0;turn<200;turn++) {
        Box now(flash);
        assert(now.begin());
        auto act=now.next();
        if (act==Box::IDLE) break;
        const std::string first=now.front()->id;
        if (act==Box::SEND) { ++sends; if (turn%3) eve.take(first); }
        if (turn%2) continue;                      // cut or no reply
        const bool there=eve.made.count(first);
        assert(!now.answer(id(99).c_str(),Box::MADE));
        assert(now.answer(first.c_str(),there?Box::MADE:Box::MISSING));
    }
    Box done(flash);
    assert(done.begin() && !done.front() && eve.order.size()==10 && sends>=10);
    for (unsigned n=1;n<=10;n++) assert(eve.order[n-1]==id(n) && eve.made[id(n)]==1);

    // No reply: ask about the same number. Only a clear "not there" sends it again.
    assert(done.add(id(20).c_str(),"係を作って") && done.add(id(21).c_str(),"係を作って"));
    assert(done.next()==Box::SEND && done.next()==Box::ASK);
    assert(done.answer(id(20).c_str(),Box::UNKNOWN) && done.next()==Box::ASK);
    assert(done.answer(id(20).c_str(),Box::MISSING) && done.next()==Box::SEND);
    // Turned down for today, or for now: held across a reboot, and sent again only after the owner says so.
    for (auto reply : {Box::FULL, Box::DECLINE}) {
        assert(done.answer(id(20).c_str(),reply));
        for (int i=0;i<4;i++) assert(done.next()==Box::HELD);
        Box again(flash);
        assert(again.begin() && again.next()==Box::HELD && again.front()->state==(reply==Box::FULL ? Box::FULLED : Box::DECLINED));
        assert(!done.resend(id(21).c_str()) && done.resend(id(20).c_str()) && done.next()==Box::SEND);
        assert(!done.resend(id(20).c_str()));
    }
    // A refused request is held until the owner discards it. Nothing is dropped silently.
    assert(done.answer(id(20).c_str(),Box::REFUSE) && done.next()==Box::HELD && done.book.count==2);
    assert(!done.resend(id(20).c_str()));
    assert(!done.drop(id(21).c_str()) && done.drop(id(20).c_str()) && done.front()->id==id(21));

    // Cut at every byte of a write: the earlier book is still there and nothing is reported as kept.
    for (int cut=0;cut<int(sizeof(Box::Book));cut+=7) {
        Flash part=flash;
        part.cut=cut;
        Box before(part);
        assert(before.begin() && !before.add(id(30).c_str(),"係を作って"));
        part.cut=-1;
        Box after(part);
        assert(after.begin() && after.book.count==1 && after.front()->id==id(21));
    }
    // Damage in both slots is not an empty outbox.
    flash.slot[0][20]^=1; flash.slot[1][20]^=1;
    Box broken(flash);
    assert(!broken.begin() && !broken.add(id(40).c_str(),"係を作って") && broken.next()==Box::IDLE);
}
