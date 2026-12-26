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
    // One waiting request shares the sector (NoteDisk below). It is carried as bytes through every
    // settings write, even when damaged, so that damage is never turned into an empty place.
    static constexpr size_t noteAt=256, noteSize=256;
    uint8_t note[noteSize];
    InboxStore() { memset(note,0xff,noteSize); }
    static bool blankNote(const uint8_t *n) {
        for(size_t i=0;i<noteSize;i++) if(n[i]!=0xff) return false;
        return true;
    }
    static uint32_t checksum(const Data &d) {
        return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(&d),offsetof(Data,crc));
    }
    bool read(unsigned slot,Data &d,uint8_t *extra=nullptr) {
        const void* bytes=nullptr;
        spi_flash_mmap_handle_t handle;
        if(esp_partition_mmap(part,slot*sector,noteAt+noteSize,SPI_FLASH_MMAP_DATA,&bytes,&handle)!=ESP_OK) return false;
        memcpy(&d,bytes,sizeof d);
        if(extra) memcpy(extra,static_cast<const uint8_t*>(bytes)+noteAt,noteSize);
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
            uint8_t extra[noteSize];
            if(!read(slot,d,extra)) return false;
            if(!memcmp(&d,&blank,sizeof d)) continue;
            empty=false;
            if(d.magic!=magic || (d.seq&1)!=slot || d.seq<=current.seq || d.crc!=checksum(d) ||
               d.ssid[32] || d.pass[63] || d.run[16] || d.receipt[47]) continue;
            current=d;
            memcpy(note,extra,noteSize);
        }
        return empty || current.seq!=0;
    }
    bool save(Data d){ return save(d,note); }
    bool save(Data d,const uint8_t *next){
        if(!part || current.seq==UINT32_MAX) return false;
        d.magic=magic;
        d.seq=current.seq+1;
        d.crc=checksum(d);
        const unsigned slot=d.seq&1;
        Data saved{};
        uint8_t kept[noteSize];
        // The settings record goes last: until it is complete, the other slot is still the current one.
        if(esp_partition_erase_range(part,slot*sector,sector)!=ESP_OK ||
           (!blankNote(next) && esp_partition_write(part,slot*sector+noteAt,next,noteSize)!=ESP_OK) ||
           esp_partition_write(part,slot*sector,&d,sizeof d)!=ESP_OK ||
           !read(slot,saved,kept) || memcmp(&d,&saved,sizeof d) || memcmp(next,kept,noteSize)) return false;
        current=saved;
        memcpy(note,kept,noteSize);
        return true;
    }
    bool clear(){
        // Everything the owner put on the device goes, the waiting request included.
        uint8_t none[noteSize];
        memset(none,0xff,noteSize);
        if(!save(Data{},none)) return false;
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

// The disk of Outbox (outbox.h) inside the settings sectors. The two settings slots already take turns,
// so a cut during a write leaves the earlier request. The other outbox slot always reads as empty.
struct NoteDisk {
    InboxStore &store;
    bool read(unsigned slot,void *out,size_t size) {
        if(!store.part || size>InboxStore::noteSize) return false;
        uint32_t seq;
        memcpy(&seq,store.note+4,sizeof seq);
        if(InboxStore::blankNote(store.note) || (seq&1)==slot) memcpy(out,store.note,size);
        else memset(out,0xff,size);
        return true;
    }
    bool write(unsigned,const void *in,size_t size) {
        if(size>InboxStore::noteSize) return false;
        uint8_t next[InboxStore::noteSize];
        memset(next,0xff,sizeof next);
        memcpy(next,in,size);
        return store.save(store.current,next);
    }
};
