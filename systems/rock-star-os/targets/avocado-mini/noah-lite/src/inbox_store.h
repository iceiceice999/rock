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
    // Local and voice Agents own their formats and integrity checks. Preserve
    // each block as-is, including unknown data. Older sectors have erased tails.
    static constexpr size_t localAt=512, localSize=1024;
    static constexpr size_t voiceAt=1536, voiceSize=2560;
    static_assert(sizeof(Data)<=noteAt && noteAt+noteSize<=localAt &&
                  localAt+localSize<=voiceAt && voiceAt+voiceSize<=sector,
                  "Inbox records overlap or exceed the sector");
    uint8_t note[noteSize];
    uint8_t local[localSize];
    uint8_t voice[voiceSize];
    InboxStore() { resetBlocks(); }
    void resetBlocks() {
        memset(note,0xff,noteSize);
        memset(local,0xff,localSize);
        memset(voice,0xff,voiceSize);
    }
    static bool erased(const uint8_t *n,size_t size) {
        for(size_t i=0;i<size;i++) if(n[i]!=0xff) return false;
        return true;
    }
    static bool blankNote(const uint8_t *n) { return erased(n,noteSize); }
    static uint32_t checksum(const Data &d) {
        return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(&d),offsetof(Data,crc));
    }
    // Compare directly in mapped flash, without a sector-sized copy on the task stack.
    template<class Check> bool inspect(unsigned slot,Check check) {
        const void* bytes=nullptr;
        spi_flash_mmap_handle_t handle;
        if(esp_partition_mmap(part,slot*sector,sector,SPI_FLASH_MMAP_DATA,&bytes,&handle)!=ESP_OK) return false;
        const bool ok=check(static_cast<const uint8_t*>(bytes));
        spi_flash_munmap(handle);
        return ok;
    }
    bool begin(){
        part=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,static_cast<esp_partition_subtype_t>(0x43),"mii_cloud");
        if(!part || part->address!=0x41e000 || part->size!=sector*2) { part=nullptr; return false; }
        current=Data{};
        resetBlocks();
        bool empty=true;
        for(unsigned slot=0;slot<2;slot++){
            if(!inspect(slot,[&](const uint8_t *bytes){
                if(erased(bytes,sizeof(Data))) return true;
                empty=false;
                Data d;
                memcpy(&d,bytes,sizeof d);
                if(d.magic!=magic || (d.seq&1)!=slot || d.seq<=current.seq || d.crc!=checksum(d) ||
                   d.ssid[32] || d.pass[63] || d.run[16] || d.receipt[47]) return true;
                current=d;
                memcpy(note,bytes+noteAt,noteSize);
                memcpy(local,bytes+localAt,localSize);
                memcpy(voice,bytes+voiceAt,voiceSize);
                return true;
            })) { part=nullptr; return false; }
        }
        if(!empty && !current.seq) { part=nullptr; return false; }
        return true;
    }
    bool save(Data d){ return save(d,note,local,voice); }
    bool save(Data d,const uint8_t *next){ return save(d,next,local,voice); }
    bool save(Data d,const uint8_t *next,const uint8_t *agents){ return save(d,next,agents,voice); }
    bool saveLocal(const uint8_t *next){ return save(current,note,next,voice); }
    bool saveVoice(const uint8_t *next){ return save(current,note,local,next); }
    bool save(Data d,const uint8_t *next,const uint8_t *agents,const uint8_t *voices){
        if(!part || !next || !agents || !voices || current.seq==UINT32_MAX) return false;
        d.magic=magic;
        d.seq=current.seq+1;
        d.crc=checksum(d);
        const unsigned slot=d.seq&1;
        // Verify all blocks before committing the settings record. A short write
        // must never make an incomplete sector newer than the last good one.
        if(esp_partition_erase_range(part,slot*sector,sector)!=ESP_OK ||
           (!blankNote(next) && esp_partition_write(part,slot*sector+noteAt,next,noteSize)!=ESP_OK) ||
           (!erased(agents,localSize) && esp_partition_write(part,slot*sector+localAt,agents,localSize)!=ESP_OK) ||
           (!erased(voices,voiceSize) && esp_partition_write(part,slot*sector+voiceAt,voices,voiceSize)!=ESP_OK) ||
           !inspect(slot,[&](const uint8_t *bytes){
               return !memcmp(bytes+noteAt,next,noteSize) && !memcmp(bytes+localAt,agents,localSize) &&
                      !memcmp(bytes+voiceAt,voices,voiceSize);
           })) return false;
        // If the final write may have reached flash, never reuse the cached older sequence.
        if(esp_partition_write(part,slot*sector,&d,sizeof d)!=ESP_OK ||
           !inspect(slot,[&](const uint8_t *bytes){ return !memcmp(bytes,&d,sizeof d); })) {
            part=nullptr;
            return false;
        }
        current=d;
        if(note!=next) memcpy(note,next,noteSize);
        if(local!=agents) memcpy(local,agents,localSize);
        if(voice!=voices) memcpy(voice,voices,voiceSize);
        return true;
    }
    bool clear(){
        // MII CLEAR clears network settings and pending work, never device-local Agents.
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
