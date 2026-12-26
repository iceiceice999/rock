// The waiting place inside mii_cloud and the exchange with the intake of Eve.
// Without arguments: the place itself. With a flash file: one boot of the device for tests/eve-device-intake.test.mjs.
#include <cassert>
#include <cstdio>
#include <iostream>
#include <string>
struct String : std::string {
    using std::string::string;
    void toCharArray(char *dest,size_t length) const { snprintf(dest,length,"%s",c_str()); }
};
#include "../src/inbox_store.h"
#include "../src/intake.h"
using Box = Outbox<NoteDisk,1>;
static const char *one="00000000-0000-4000-8000-000000000001", *two="00000000-0000-4000-8000-000000000002";
static const char *receipt="MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7";
static_assert(sizeof(Box::Book)<=InboxStore::noteSize,"The request does not fit");
static_assert(InboxStore::noteAt>=sizeof(InboxStore::Data),"The request covers the settings");

// The writer of the shipped firmware: 176 bytes at the head of the sector and nothing else.
static void shipped(uint32_t seq,const char *ssid) {
    InboxStore::Data d{};
    d.magic=InboxStore::magic; d.seq=seq;
    strcpy(d.ssid,ssid); strcpy(d.pass,"sample-only"); strcpy(d.run,"49225439551"); strcpy(d.receipt,receipt);
    d.crc=InboxStore::checksum(d);
    memset(flash+(seq&1)*4096,0xff,4096);
    memcpy(flash+(seq&1)*4096,&d,sizeof d);
}
struct Boot {
    InboxStore store;
    NoteDisk disk{store};
    Box box{disk};
    bool up=false;
    Boot() { up=store.begin() && box.begin(); }
};

static void place() {
    memset(flash,0xff,sizeof flash);
    shipped(6,"old"); shipped(7,"home");
    uint8_t before[8192];
    memcpy(before,flash,sizeof flash);
    {
        Boot a;
        assert(a.up && !a.box.front() && !strcmp(a.store.current.ssid,"home") && !strcmp(a.store.current.receipt,receipt));
        assert(!memcmp(before,flash,sizeof flash));
        // Without a request the bytes stay what the shipped firmware writes.
        assert(a.store.wifi("cafe","sample-only"));
        for(size_t i=sizeof(InboxStore::Data);i<4096;i++) assert(flash[i]==0xff);
        assert(a.box.add(one,"議事録をまとめる係を作って"));
        assert(!a.box.add(two,"別の係を作って") && a.box.add(one,"議事録をまとめる係を作って"));
    }
    {
        // Every settings write carries the request, and the settings survive the request.
        Boot b;
        assert(b.up && !strcmp(b.box.front()->id,one) && !strcmp(b.store.current.ssid,"cafe") && !strcmp(b.store.current.receipt,receipt));
        assert(b.store.selectRun("49225439552") && b.store.received(receipt) && b.store.wifi("home","sample-only"));
        assert(b.box.next()==Box::SEND);
    }
    {
        Boot c;
        assert(c.up && c.box.next()==Box::ASK && !strcmp(c.store.current.ssid,"home"));
        // Power lost while writing: the earlier settings and the earlier request are both there.
        interruptWrite=true;
        assert(!c.box.answer(one,Box::MADE) && !c.store.wifi("lost","sample-only"));
        interruptWrite=false;
    }
    {
        Boot d;
        assert(d.up && d.box.next()==Box::ASK && !strcmp(d.box.front()->id,one) && !strcmp(d.store.current.ssid,"home"));
        // Damage is reported, a settings write does not hide it, and the settings still work.
        flash[(d.store.current.seq&1)*4096+InboxStore::noteAt+40]^=1;
        Boot e;
        assert(!e.up && !strcmp(e.store.current.ssid,"home") && e.store.wifi("cafe","sample-only"));
        Boot f;
        assert(!f.up && !strcmp(f.store.current.ssid,"cafe") && !f.box.add(two,"別の係を作って"));
        // Clearing the device leaves no word of the request in either sector.
        assert(f.store.clear());
        Boot g;
        assert(g.up && !g.box.front() && !g.store.current.ssid[0]);
        for(size_t i=InboxStore::noteAt;i<4096;i++) assert(flash[i]==0xff && flash[4096+i]==0xff);
    }
}

static void words() {
    uint8_t random[16];
    memset(random,0xff,sizeof random);
    char id[37], out[400];
    intake::number(random,id);
    assert(!strcmp(id,"ffffffff-ffff-4fff-bfff-ffffffffffff") && Box::uuid(id));
    memset(random,0,sizeof random);
    intake::number(random,id);
    assert(!strcmp(id,"00000000-0000-4000-8000-000000000000") && Box::uuid(id));
    assert(intake::body(one,"a\"b\\c",out,sizeof out) && strstr(out,"\"text\":\"a\\\"b\\\\c\",\"confirm\":true}"));
    assert(!intake::body(one,"a\nb",out,sizeof out));
    // The longest text that fits the box, every byte escaped, still fits. A short buffer is refused, never cut.
    assert(intake::body(one,std::string(146,'"').c_str(),out,sizeof out));
    for(size_t size=0;size<100;size++) assert(!intake::body(one,"係を作って議事録をまとめる係を作って",out,size));
    auto judge=[](int code,const char *state,const char *id) {
        intake::Reply r{};
        r.code=code; strcpy(r.state,state); strcpy(r.id,id);
        return intake::judge<Box>(r,one);
    };
    assert(judge(200,"made",one)==Box::MADE && judge(200,"made",two)==Box::UNKNOWN && judge(503,"made",one)==Box::UNKNOWN);
    // A closed intake answers 404 too. Only a stated "missing" about this number may send again.
    assert(judge(404,"",one)==Box::UNKNOWN && judge(404,"missing",one)==Box::MISSING && judge(401,"",one)==Box::UNKNOWN);
    assert(judge(0,"",one)==Box::UNKNOWN && judge(409,"pending",one)==Box::UNKNOWN);
}

// What was turned down stays, and no later step sends it until the owner asks for it.
static void held() {
    struct Fixed {
        int code; const char *state; int posts=0, gets=0;
        intake::Reply answer() const {
            intake::Reply r{};
            r.code=code; strcpy(r.id,one); strcpy(r.state,state);
            return r;
        }
        intake::Reply post(const char*,const char*) { posts++; return answer(); }
        intake::Reply get(const char*) { gets++; return answer(); }
    };
    const struct { int code; const char *state; intake::Told told; } turned[]={
        {409,"missing",intake::DECLINED},{429,"full",intake::FULL}};
    for(const auto &t:turned) {
        memset(flash,0xff,sizeof flash);
        Boot boot;
        Fixed link{t.code,t.state};
        intake::Reply reply;
        assert(boot.up && boot.box.add(one,"議事録をまとめる係を作って"));
        for(int i=0;i<4;i++) assert(intake::step(boot.box,link,reply)==t.told);
        Boot again;
        for(int i=0;i<4;i++) assert(intake::step(again.box,link,reply)==t.told);
        assert(link.posts==1 && !link.gets && again.box.front());
        assert(again.box.resend(one) && intake::step(again.box,link,reply)==t.told && link.posts==2);
    }
}
// Clearing the device while the box is in use: nothing is asked, sent or written back.
static void cleared() {
    struct Clearing {
        InboxStore *store; bool during; int talks=0;
        intake::Reply answer() { talks++; if(during) assert(store->clear()); return intake::Reply{}; }
        intake::Reply post(const char*,const char*) { return answer(); }
        intake::Reply get(const char*) { return answer(); }
    };
    for(int sent=0;sent<3;sent++) {
        memset(flash,0xff,sizeof flash);
        Boot boot;
        Clearing link{&boot.store,sent==2};
        intake::Reply reply;
        assert(boot.up && boot.box.add(one,"議事録をまとめる係を作って"));
        if(sent==1) assert(boot.box.next()==Box::SEND);
        if(sent==2) assert(intake::step(boot.box,link,reply)==intake::NOTHING);
        else assert(boot.store.clear());
        const int before=link.talks;
        assert(!boot.box.answer(one,Box::MISSING) && !boot.box.drop(one) && !boot.box.resend(one));
        assert(intake::step(boot.box,link,reply)==intake::NOTHING && link.talks==before && !boot.box.front());
        assert(boot.store.wifi("cafe","sample-only"));
        for(size_t i=InboxStore::noteAt;i<4096;i++) assert(flash[i]==0xff && flash[4096+i]==0xff);
        assert(boot.box.add(two,"別の係を作って"));
        Boot next;
        assert(next.up && !strcmp(next.box.front()->id,two));
    }
}

struct Pipe {
    intake::Reply talk(const char *method,const char *path,const char *body) {
        std::cout<<method<<'\t'<<path<<'\t'<<body<<std::endl;
        intake::Reply r{};
        std::string code,id,state,name;
        // No answer: power or the network is gone.
        if(!std::getline(std::cin,code)) exit(9);
        std::getline(std::cin,id); std::getline(std::cin,state); std::getline(std::cin,name);
        r.code=atoi(code.c_str());
        snprintf(r.id,sizeof r.id,"%s",id.c_str());
        snprintf(r.state,sizeof r.state,"%s",state.c_str());
        snprintf(r.name,sizeof r.name,"%s",name.c_str());
        return r;
    }
    intake::Reply post(const char *path,const char *body) { return talk("POST",path,body); }
    intake::Reply get(const char *path) { return talk("GET",path,""); }
};

int main(int argc,char **argv) {
    if(argc==1) { place(); words(); held(); cleared(); return 0; }
    memset(flash,0xff,sizeof flash);
    if(FILE *in=fopen(argv[1],"rb")) { assert(fread(flash,1,sizeof flash,in)==sizeof flash); fclose(in); }
    const std::string file=argv[1];
    auto keep=[&] { FILE *out=fopen(file.c_str(),"wb"); assert(out && fwrite(flash,1,sizeof flash,out)==sizeof flash); fclose(out); };
    Boot boot;
    assert(boot.up);
    if(argc==4) { const bool kept=boot.box.add(argv[2],argv[3]); keep(); return kept?0:3; }
    // What is on the flash when the request leaves is what the next boot finds.
    struct Saving : Pipe {
        decltype(keep) &save;
        explicit Saving(decltype(keep) &s) : save(s) {}
        intake::Reply post(const char *p,const char *b) { save(); return Pipe::post(p,b); }
        intake::Reply get(const char *p) { save(); return Pipe::get(p); }
    } link(keep);
    intake::Reply reply;
    const auto told=intake::step(boot.box,link,reply);
    keep();
    std::cout<<"TOLD\t"<<intake::line(told)<<(told==intake::MADE?reply.name:"")<<'\t'<<(boot.box.front()?1:0)<<std::endl;
}
