#pragma once
#include <cstddef>
#include <cstring>
#include <cstdint>

static uint8_t flash[8192];
static bool interruptWrite;
using spi_flash_mmap_handle_t = unsigned;
using esp_partition_subtype_t = unsigned;
struct esp_partition_t { size_t size; size_t address; };
enum { ESP_OK, ESP_PARTITION_TYPE_DATA, SPI_FLASH_MMAP_DATA };
inline esp_partition_t *esp_partition_find_first(int, unsigned subtype, const char *name) {
    static esp_partition_t part{sizeof(flash),0x41c000};
    static esp_partition_t cloud{sizeof(flash),0x41e000};
    if (subtype==0x43 && !strcmp(name,"mii_cloud")) return &cloud;
    return subtype == 0x42 && !strcmp(name, "noah") ? &part : nullptr;
}
inline int esp_partition_mmap(const esp_partition_t *, size_t offset, size_t, int,
                              const void **out, unsigned *handle) {
    *out = flash + offset;
    *handle = 1;
    return ESP_OK;
}
inline void spi_flash_munmap(unsigned) {}
inline int esp_partition_erase_range(const esp_partition_t *, size_t offset, size_t size) {
    memset(flash + offset, 0xff, size);
    return ESP_OK;
}
inline int esp_partition_write(const esp_partition_t *, size_t offset, const void *data, size_t size) {
    memcpy(flash + offset, data, interruptWrite ? size / 2 : size);
    return ESP_OK;
}
