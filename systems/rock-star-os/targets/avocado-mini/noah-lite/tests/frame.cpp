#include <cassert>
#include <cstring>
#include <cstdint>
#include "../src/frame.h"
int main() {
    Frame frame;
    char chunk[161];
    memset(chunk, '0', 160);
    chunk[160] = 0;
    assert(!frame.append(chunk));
    assert(frame.begin());
    assert(!frame.append("00"));
    chunk[30] = 'x';
    assert(!frame.append(chunk));
    chunk[30] = '0';
    assert(!frame.verify(0));
    for (int i=0; i<810; ++i) assert(frame.append(chunk));
    assert(!frame.append(chunk));
    assert(frame.received() == 64800);
    uint8_t black[64800]{};
    uint32_t crc = esp_rom_crc32_le(0, black, sizeof(black));
    assert(frame.verify(crc));
    assert(!frame.verify(crc ^ 1));
    frame.drop();
    assert(!frame.verify(crc));
}
