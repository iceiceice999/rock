// Native protocol harness. The sensor values and USB clock are synthetic.
#include "src/job.h"
#include <cassert>
#include <cstdio>
#include <iostream>
#include <string>

int main() {
    Job job{};
    OfflineClock clock;
    const char *first = "00112233445566778899aabbccddeeff";
    const char *other = "10112233445566778899aabbccddeeff";
    assert(command(job, "ARM", first));
    assert(!command(job, "ARM", other));
    for (unsigned t = 0; t < 5000; ++t) assert(!clock.due(t, t % 2048));
    assert(!clock.due(6000, 4999 % 2048));
    assert(clock.due(6500, 4999 % 2048));
    sample(job, 101);
    assert(command(job, "ARM", first) && job.count == 1);
    assert(command(job, "STOP", first));
    sample(job, 102);
    assert(job.phase == STOPPED && job.count == 1);
    assert(command(job, "ACK", first));
    assert(command(job, "ARM", other));
    sample(job, 256);
    assert(job.phase == FAILED);
    job = {};
    std::string op, id;
    while (std::cin >> op >> id) {
        if (op == "DETACH") {
            for (unsigned t = 5001; t <= 15000; ++t)
                if (clock.due(t, 4999 % 2048)) sample(job, 100 + job.count);
            continue;
        }
        if (!command(job, op.c_str(), id.c_str())) {
            std::cout << "NOAH REJECT" << std::endl;
            continue;
        }
        const char *names[] = {"EMPTY", "WAITING", "DONE", "RELEASED", "STOPPED", "FAILED"};
        std::cout << "NOAH " << job.id << " " << names[job.phase];
        if (job.phase == DONE)
            for (auto value : job.samples) std::cout << " " << int(value);
        std::cout << std::endl;
    }
}
