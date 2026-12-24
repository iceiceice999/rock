#include <cassert>
#include "../src/store.h"

int main() {
    memset(flash, 0xff, sizeof(flash));
    Job job{}, loaded{};
    Store initial;
    assert(initial.restore(job));
    assert(command(job, "ARM", "0123456789abcdef0123456789abcdef"));
    assert(initial.save(job));
    for (int i = 0; i < 8; ++i) {
        Store afterReset;
        assert(afterReset.restore(loaded) && !memcmp(&loaded, &job, sizeof(job)));
        sample(job, 75 + i);
        interruptWrite = true;
        assert(!afterReset.save(job));
        Store recovered;
        Job old{};
        assert(recovered.restore(old) && !memcmp(&old, &loaded, sizeof(old)));
        interruptWrite = false;
        assert(recovered.save(job));
    }
    Store finalBoot;
    assert(finalBoot.restore(loaded) && loaded.phase == DONE && !memcmp(&loaded, &job, sizeof(job)));
    flash[0] ^= 1;
    flash[4096] ^= 1;
    Store damaged;
    assert(!damaged.restore(loaded));
}
