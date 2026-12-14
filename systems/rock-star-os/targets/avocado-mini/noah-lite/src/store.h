#pragma once
#include "job.h"
#include "resident.h"
#include <esp_partition.h>
#include <esp_rom_crc.h>

struct Record {
    uint32_t magic;
    uint32_t seq;
    Job job;
    uint8_t extension;
    uint32_t crc;
};
static_assert(sizeof(Record) == 56, "Unexpected job format");

struct Extension {
    Resident state;
    uint32_t seq, crc;
};
static_assert(sizeof(Extension)==72, "Unexpected resident format");

class Store {
    const esp_partition_t *part = nullptr;
    uint32_t seq = 0;
    static constexpr size_t sector = 4096;
    static constexpr uint32_t magic = 0x31484f4e;

    template<typename T> bool read(unsigned slot, T &record, size_t offset=0) {
        const void *mapped = nullptr;
        spi_flash_mmap_handle_t handle;
        if (esp_partition_mmap(part, sector * slot + offset, sizeof(record),
                               SPI_FLASH_MMAP_DATA, &mapped, &handle) != ESP_OK) return false;
        memcpy(&record, mapped, sizeof(record));
        spi_flash_munmap(handle);
        return true;
    }

    template<typename T> static uint32_t checksum(const T &r) {
        return esp_rom_crc32_le(0, reinterpret_cast<const uint8_t *>(&r), offsetof(T, crc));
    }

public:
    Resident agent{};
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
                Extension e{};
                if (r.extension && (r.extension!=1 || !read(slot,e,64) ||
                    e.seq!=r.seq || e.crc!=checksum(e) || !e.state.id)) continue;
                agent=e.state;
                seq = r.seq;
                job = r.job;
            }
        }
        if (!seq) return blank;
        if (job.phase==EMPTY) return agent.id && !job.id[0] && !job.count;
        return job.id[32] == 0 && validId(job.id) && job.phase >= WAITING
            && job.phase <= FAILED && job.count <= 8
            && (job.phase != WAITING || job.count < 8)
            && (job.phase != DONE || job.count == 8);
    }

    bool save(const Job &job) {
        if (!part || seq == UINT32_MAX) return false;
        Record r{magic, seq + 1, job, uint8_t(agent.id!=0), 0}, saved{};
        Extension e{agent, r.seq, 0}, copy{};
        e.crc=checksum(e);
        r.crc = checksum(r);
        unsigned slot = r.seq & 1;
        // Keep the previous valid sector until the replacement passes readback.
        if (esp_partition_erase_range(part, sector * slot, sector) != ESP_OK ||
            (agent.id && (esp_partition_write(part, sector*slot+64, &e, sizeof e)!=ESP_OK ||
                !read(slot,copy,64) || memcmp(&copy,&e,sizeof e))) ||
            esp_partition_write(part, sector * slot, &r, sizeof(r)) != ESP_OK ||
            !read(slot, saved) || memcmp(&saved, &r, sizeof(r))) return false;
        seq = r.seq;
        return true;
    }
};
