// Use the real firmware receiver with simulated BLE callbacks and the Swift packets.
#include "../../src/lesson_ble.h"
#include "../../src/lesson_japanese.h"
#include <cassert>
#include <iostream>

int main() {
    LessonBle link;
    int cases = 0;
    while (std::cin.peek() != EOF) {
        const int length = std::cin.get();
        assert(length > 0 && length <= 144 && link.begin());
        char text[145]{}, received[145]{};
        assert(std::cin.read(text, length));
        for (int offset = 0; offset < length;) {
            const int size = std::cin.get();
            uint8_t frame[20]{};
            assert(size >= 3 && size <= 20);
            assert(std::cin.read(reinterpret_cast<char *>(frame), size));
            link.receive(1, true, frame, size);
            offset += size - 2;
            if (offset < length) assert(link.poll(received) == 0);
        }
        link.disconnected(1);
        assert(link.poll(received) == 1 && !strcmp(text, received));
        if (cases < 3) {
            lesson::Steps plan;
            assert(lesson::parse(received, plan));
            assert(plan.trigger <= 4 && *lesson::eventName(plan.trigger));
            if (cases == 0) assert(!strcmp(plan.code, "F025R005") && plan.trigger == 0);
            if (cases == 1) assert(!strcmp(plan.code, "T003") && !strcmp(plan.label, "お茶"));
            if (cases == 2) assert(!strcmp(plan.code, "T005") && plan.trigger == 1);
        }
        link.end();
        ++cases;
    }
    assert(cases == 147);
    std::cout << cases << " Swift -> Cardputer transfers passed" << std::endl;
}
