#pragma once
#include <esp_rom_crc.h>
#include <stddef.h>
#include <string.h>
#include "voice_cue.h"
#include "lesson_text.h"
#include "pocket_agent.h"

namespace spoken {
static constexpr unsigned cues=3, prompts=4;
struct Action {
    // For an existing rule remember the name and exact revision. A new rule
    // in the same slot must never inherit a deleted rule's voice shortcut.
    uint32_t revision;
    char name[13];
    uint8_t minutes;
    void link(const pocket::Rule &r) {
        minutes=0;
        strcpy(name,r.name);
        revision=esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(&r),sizeof r);
    }
    bool valid() const {
        return minutes? (minutes==1 || minutes==5 || minutes==25) && !name[0]: pocket::printable(name);
    }
    int find(const pocket::Library &rules) const {
        for(unsigned i=0;i<rules.count;i++) {
            Action got{};
            got.link(rules.items[i]);
            if(!strcmp(name,got.name) && revision==got.revision) return int(i);
        }
        return -1;
    }
};
struct Entry { voicecue::Cue sound; Action action; };
struct Book {
    uint32_t magic,used,online;
    Entry items[cues];
    char instructions[prompts][textBytes+1];
    uint32_t crc;
    static constexpr uint32_t version=0x31435645;
    uint32_t checksum() const {
        return esp_rom_crc32_le(0,reinterpret_cast<const uint8_t*>(this),offsetof(Book,crc));
    }
    bool valid() const {
        if(magic!=version || used>cues || online>prompts || crc!=checksum()) return false;
        for(unsigned i=0;i<used;i++) if(!items[i].action.valid() || !items[i].sound.valid()) return false;
        for(unsigned i=0;i<online;i++)
            if(!printableText(instructions[i],strnlen(instructions[i],textBytes+1))) return false;
        return true;
    }
    // Require both a close match and a gap from the runner-up. Never for
    // permission, user identity or a network action.
    int match(const Word &sample) const {
        int first=999,second=999,id=-1;
        for(unsigned i=0;i<used;i++) {
            int d=items[i].sound.distance(sample);
            if(d<first) { second=first; first=d; id=int(i); }
            else if(d<second) second=d;
        }
        return first<=200 && second-first>=55?id:-1;
    }
};
struct Library {
    Book book;
    uint8_t reserved[2560-sizeof(Book)];
    template<class Disk> bool load(const Disk &disk) {
        static_assert(sizeof(Library)==Disk::voiceSize,"Voice library and journal size differ");
        if(!disk.part) return false;
        memcpy(this,disk.voice,sizeof *this);
        if(Disk::erased(disk.voice,sizeof *this)) {
            memset(&book,0,sizeof book);
            book.magic=Book::version;
            book.crc=book.checksum();
        }
        return book.valid() && Disk::erased(reserved,sizeof reserved);
    }
    template<class Disk> bool commit(Disk &disk) {
        book.crc=book.checksum();
        return book.valid() && disk.saveVoice(reinterpret_cast<const uint8_t*>(this)) && load(disk);
    }
};
static_assert(sizeof(Book)<2560,"Voice book overflow");
}
