#pragma once
#include <esp_partition.h>
#include <esp_rom_crc.h>

// Dedicated two-sector journal. Never format an unknown partition.
struct InboxStore {
    struct Data {
        uint32_t magic, seq;
        char ssid[33], pass[64], run[17], receipt[48];
        uint8_t pad[2];
        uint32_t crc;
    } current{};
    static_assert(sizeof(Data)==176,"Unexpected inbox record layout");
    const esp_partition_t *part=nullptr;
    static constexpr uint32_t magic=0x3149494d;
    static constexpr size_t sector=4096;
    static uint32_t checksum(const Data &d) {
        return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(&d),offsetof(Data,crc));
    }
    bool read(unsigned slot,Data &d) {
        const void* bytes=nullptr;
        spi_flash_mmap_handle_t handle;
        if(esp_partition_mmap(part,slot*sector,sizeof d,SPI_FLASH_MMAP_DATA,&bytes,&handle)!=ESP_OK) return false;
        memcpy(&d,bytes,sizeof d);
        spi_flash_munmap(handle);
        return true;
    }
    bool begin(){
        part=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,static_cast<esp_partition_subtype_t>(0x43),"mii_cloud");
        if(!part || part->address!=0x41e000 || part->size!=sector*2) return false;
        Data blank;
        memset(&blank,0xff,sizeof blank);
        bool empty=true;
        for(unsigned slot=0;slot<2;slot++){
            Data d{};
            if(!read(slot,d)) return false;
            if(!memcmp(&d,&blank,sizeof d)) continue;
            empty=false;
            if(d.magic!=magic || (d.seq&1)!=slot || d.seq<=current.seq || d.crc!=checksum(d) ||
               d.ssid[32] || d.pass[63] || d.run[16] || d.receipt[47]) continue;
            current=d;
        }
        return empty || current.seq!=0;
    }
    bool save(Data d){
        if(!part || current.seq==UINT32_MAX) return false;
        d.magic=magic;
        d.seq=current.seq+1;
        d.crc=checksum(d);
        const unsigned slot=d.seq&1;
        Data saved{};
        if(esp_partition_erase_range(part,slot*sector,sector)!=ESP_OK ||
           esp_partition_write(part,slot*sector,&d,sizeof d)!=ESP_OK ||
           !read(slot,saved) || memcmp(&d,&saved,sizeof d)) return false;
        current=saved;
        return true;
    }
    bool clear(){
        if(!save({})) return false;
        return esp_partition_erase_range(part,((current.seq&1)^1)*sector,sector)==ESP_OK;
    }
    bool wifi(const String &ssid,const String &key){
        Data d=current;
        memset(d.ssid,0,sizeof d.ssid);
        memset(d.pass,0,sizeof d.pass);
        ssid.toCharArray(d.ssid,sizeof d.ssid);
        key.toCharArray(d.pass,sizeof d.pass);
        return save(d);
    }
    bool selectRun(const char* run){
        Data d=current;
        strcpy(d.run,run);
        memset(d.receipt,0,sizeof d.receipt);
        return save(d);
    }
    bool received(const char* receipt){
        Data d=current;
        strcpy(d.receipt,receipt);
        return save(d);
    }
};
