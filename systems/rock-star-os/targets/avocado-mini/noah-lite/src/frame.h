#pragma once
#include <esp_rom_crc.h>
#include <memory>

class Frame {
    static constexpr size_t bytes = 240 * 135 * 2;
    std::unique_ptr<uint16_t[]> pixels;
    size_t offset = 0;
    static int digit(char c) {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        return -1;
    }
public:
    bool begin() {
        offset = 0;
        pixels.reset(new (std::nothrow) uint16_t[bytes / 2]);
        return bool(pixels);
    }
    bool append(const char *hex) {
        if (!pixels || strlen(hex) != 160 || offset + 80 > bytes) return false;
        auto p = reinterpret_cast<uint8_t*>(pixels.get());
        for (size_t i = 0; i < 80; ++i) {
            int h = digit(hex[2*i]), l = digit(hex[2*i+1]);
            if (h < 0 || l < 0) return false;
            p[offset+i] = (h << 4) | l;
        }
        offset += 80;
        return true;
    }
    size_t received() const { return offset; }
    uint16_t *verify(uint32_t checksum) {
        return pixels && offset == bytes &&
            esp_rom_crc32_le(0, reinterpret_cast<uint8_t*>(pixels.get()), bytes) == checksum
            ? pixels.get() : nullptr;
    }
    void drop() { pixels.reset(); offset = 0; }
};
