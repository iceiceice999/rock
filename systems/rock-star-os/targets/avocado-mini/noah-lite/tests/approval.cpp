#include <cassert>
#include "../src/approval.h"

int main() {
    Approval armed;
    armed.ready = true;
    assert(armed.update(20, true, true, false) == Approval::WAIT);
    assert(armed.update(90, true, false, false) == Approval::ALLOW);
    assert(armed.update(100, true, false, true) == Approval::DENY);
    Approval a;
    assert(a.update(500, true, true, false) == Approval::WAIT);
    assert(a.update(600, true, false, false) == Approval::WAIT);
    assert(a.update(700, true, true, false) == Approval::WAIT);
    assert(a.update(5700, true, false, false) == Approval::WAIT);
    assert(a.update(5900, true, true, false) == Approval::WAIT);
    assert(a.update(6010, true, false, false) == Approval::ALLOW);
    assert(a.update(6100, true, true, true) == Approval::DENY);
    assert(a.update(45000, true, false, false) == Approval::EXPIRE);
    assert(a.update(100, false, true, false) == Approval::EXPIRE);
    Approval trust;
    assert(trust.update(45000, true, false, false, 60000) == Approval::WAIT);
    assert(trust.update(59999, true, false, false, 60000) == Approval::WAIT);
    assert(trust.update(60000, true, false, false, 60000) == Approval::EXPIRE);
}
