#pragma once
#include <esp_rom_crc.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

// Confirmed requests waiting for the network, sent one at a time in order. Ten at most (candidate);
// a device that keeps them beside its settings holds one (Outbox<NoteDisk,1>, inbox_store.h).
// Disk has: bool read(unsigned slot, void*, size_t) and bool write(unsigned slot, const void*, size_t).
// Two slots take turns, so a cut during a write leaves the earlier book readable.
template<typename Disk, unsigned Limit = 10> struct Outbox {
    static constexpr unsigned limit = Limit;
    static constexpr uint32_t magic = 0x3158424f;
    enum State : uint32_t { FRESH, SENT, REFUSED, DECLINED, FULLED };   // numbers are on the flash: only add
    enum Reply { MADE, MISSING, UNKNOWN, FULL, REFUSE, DECLINE };
    enum Act { IDLE, SEND, ASK, HELD };
    struct Entry { char id[37]; char text[147]; State state; };   // 48 characters of UTF-8
    struct Book { uint32_t magic, seq, count; Entry rows[limit]; uint32_t crc; } book{};
    static_assert(sizeof(Entry)==188 && sizeof(Book)==16+188*Limit, "Unexpected outbox layout");
    Disk &disk;
    bool healthy = false;
    explicit Outbox(Disk &d) : disk(d) {}

    static uint32_t checksum(const Book &b) {
        return esp_rom_crc32_le(0, reinterpret_cast<const uint8_t*>(&b), offsetof(Book,crc));
    }
    static bool uuid(const char *v) {
        if (strnlen(v,37)!=36 || v[14]!='4' || !strchr("89ab",v[19])) return false;
        for (int i=0;i<36;i++)
            if (i==8||i==13||i==18||i==23 ? v[i]!='-' : !strchr("0123456789abcdef",v[i])) return false;
        return true;
    }
    static bool valid(const Book &b) {
        if (b.magic!=magic || b.count>limit || b.crc!=checksum(b)) return false;
        for (unsigned i=0;i<b.count;i++)
            if (!uuid(b.rows[i].id) || b.rows[i].text[146] || !b.rows[i].text[0] || b.rows[i].state>FULLED) return false;
        return true;
    }
    // Damage in both slots is reported, never treated as an empty outbox.
    bool begin() {
        bool empty=true;
        book={};
        healthy=false;
        for (unsigned slot=0;slot<2;slot++) {
            Book b;
            if (!disk.read(slot,&b,sizeof b)) return false;
            auto bytes=reinterpret_cast<const uint8_t*>(&b);
            bool blank=true;
            for (size_t i=0;i<sizeof b;i++) blank=blank && bytes[i]==0xff;
            if (blank) continue;
            empty=false;
            if (valid(b) && (b.seq&1)==slot && b.seq>book.seq) book=b;
        }
        return healthy=empty || book.seq;
    }
    // The place can be emptied from outside while this box is in use (clearing the device).
    // What is on the flash wins: a request that is gone there is never asked, sent or written back.
    void sync() {
        if (!healthy || !book.seq) return;
        Book now;
        if (!disk.read(book.seq&1,&now,sizeof now) || memcmp(&now,&book,sizeof now)) begin();
    }
    bool save(Book next) {
        if (!healthy || book.seq==UINT32_MAX) return false;
        next.magic=magic;
        next.seq=book.seq+1;
        next.crc=checksum(next);
        Book back;
        if (!disk.write(next.seq&1,&next,sizeof next) || !disk.read(next.seq&1,&back,sizeof back) ||
            memcmp(&next,&back,sizeof next)) return false;
        book=next;
        return true;
    }
    // Only after the owner pressed Enter on this text. False means it was not kept: say so on the screen.
    bool add(const char *id, const char *text) {
        sync();
        const size_t size=strlen(text);
        if (!uuid(id) || !size || size>146) return false;
        for (unsigned i=0;i<book.count;i++)
            if (!strcmp(book.rows[i].id,id)) return !strcmp(book.rows[i].text,text);
        if (book.count>=limit) return false;
        Book next=book;
        Entry &row=next.rows[next.count++];
        row={};
        strcpy(row.id,id);
        strcpy(row.text,text);
        return save(next);
    }
    const Entry *front() { sync(); return book.count ? book.rows : nullptr; }
    // What to do now for the oldest request. SEND is returned only once the attempt is on record,
    // so a cut after sending asks about the same number instead of sending again.
    // HELD waits for the owner: nothing turned down is sent again by itself.
    Act next() {
        sync();
        if (!healthy || !book.count) return IDLE;
        if (book.rows[0].state>=REFUSED) return HELD;
        if (book.rows[0].state==SENT) return ASK;
        Book b=book;
        b.rows[0].state=SENT;
        return save(b) ? SEND : IDLE;
    }
    // The reply must name the request it answers. MISSING is the answer to a question: the number may be sent.
    // DECLINE is the same word in answer to a send: it was turned down.
    bool answer(const char *id, Reply reply) {
        sync();
        if (!book.count || strcmp(book.rows[0].id,id) || book.rows[0].state!=SENT) return false;
        if (reply==UNKNOWN) return true;
        if (reply==MADE) return drop(id);
        Book b=book;
        b.rows[0].state=reply==REFUSE ? REFUSED : reply==DECLINE ? DECLINED : reply==FULL ? FULLED : FRESH;
        return save(b);
    }
    // Only when the owner asks for it. A refused text would be refused again, so it can only be discarded.
    bool resend(const char *id) {
        sync();
        if (!book.count || strcmp(book.rows[0].id,id) || book.rows[0].state<DECLINED) return false;
        Book b=book;
        b.rows[0].state=FRESH;
        return save(b);
    }
    // Used for a made request, and when the owner discards one that was refused.
    bool drop(const char *id) {
        sync();
        if (!book.count || strcmp(book.rows[0].id,id)) return false;
        Book b=book;
        for (unsigned i=1;i<b.count;i++) b.rows[i-1]=b.rows[i];
        b.rows[--b.count]={};
        return save(b);
    }
};
