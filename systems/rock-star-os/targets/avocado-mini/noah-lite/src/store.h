#pragma once
#include "job.h"
#include <esp_partition.h>
#include <esp_rom_crc.h>

struct Record {
    uint32_t magic;
    uint32_t seq;
    Job job;
    uint8_t reserved;
    uint32_t crc;
};
static_assert(sizeof(Record) == 56, "Unexpected job format");

class Store {
    const esp_partition_t *part = nullptr;
    uint32_t seq = 0;
    static constexpr size_t sector = 4096;
    static constexpr uint32_t magic = 0x31484f4e;

    bool read(unsigned slot, Record &record) {
        const void *mapped = nullptr;
        spi_flash_mmap_handle_t handle;
        if (esp_partition_mmap(part, sector * slot, sizeof(record),
                               SPI_FLASH_MMAP_DATA, &mapped, &handle) != ESP_OK) return false;
        memcpy(&record, mapped, sizeof(record));
        spi_flash_munmap(handle);
        return true;
    }

    static uint32_t checksum(const Record &r) {
        return esp_rom_crc32_le(0, reinterpret_cast<const uint8_t *>(&r), offsetof(Record, crc));
    }

public:
    bool restore(Job &job) {
        part = esp_partition_find_first(ESP_PARTITION_TYPE_DATA,
            static_cast<esp_partition_subtype_t>(0x42), "noah");
        if (!part || part->size != 2 * sector) return false;
        bool blank = true;
        for (unsigned slot = 0; slot < 2; ++slot) {
            Record r{};
            if (!read(slot, r)) return false;
            Record erased;
            memset(&erased, 0xff, sizeof(erased));
            if (!memcmp(&r, &erased, sizeof(r))) continue;
            blank = false;
            if (r.magic != magic || !r.seq || (r.seq & 1) != slot || r.crc != checksum(r)) continue;
            if (r.seq > seq) {
                seq = r.seq;
                job = r.job;
            }
        }
        if (!seq) return blank;
        return job.id[32] == 0 && validId(job.id) && job.phase >= WAITING
            && job.phase <= FAILED && job.count <= 8
            && (job.phase != WAITING || job.count < 8)
            && (job.phase != DONE || job.count == 8);
    }

    bool save(const Job &job) {
        if (!part || seq == UINT32_MAX) return false;
        Record r{magic, seq + 1, job, 0, 0}, saved{};
        r.crc = checksum(r);
        unsigned slot = r.seq & 1;
        // Keep the previous valid sector until the replacement passes readback.
        if (esp_partition_erase_range(part, sector * slot, sector) != ESP_OK ||
            esp_partition_write(part, sector * slot, &r, sizeof(r)) != ESP_OK ||
            !read(slot, saved) || memcmp(&saved, &r, sizeof(r))) return false;
        seq = r.seq;
        return true;
    }
};
