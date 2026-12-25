#include <cassert>
#include <string>
#include "../src/store.h"
#include "../src/work_plan.h"
using namespace work;
static std::string card(std::string id="123",std::string title="商品名のネーミング",std::string content="制作",std::string price="1万円〜3万円"){
    return "<div class=\"c-searchItem c-searchItem-bordered\"><div class=\"c-itemInfo_title\"><a href=\"https://coconala.com/requests/"+id+"\">"+title+"</a></div><p>"+content+"</p>"
       "<div class=\"c-itemTileContent_inner-budget\"><span>"+price+"</span></div>"
       "<div class=\"c-itemTile_tile-proposalCount\"><i class=\"c-itemTileLine_emphasis-proposalCount\"> 5 </i></div>"
       "<div class=\"c-itemTileLine_remainingDays\">あと<span>3</span>日</div></div>";
}
static const char *load(Batch &b,const std::string &page,size_t received){
    Parser parser(b,1800000000);
    parser.feed(page.data(),received);
    return verdict(b,int(page.size()-received));
}
static std::string swap(std::string page,const std::string &from,const std::string &to){
    for(size_t at=0;(at=page.find(from,at))!=std::string::npos;at+=to.size()) page.replace(at,from.size(),to);
    return page;
}
// Unread boards: the previous list and its time stay, and only the site widens the interval.
static void unreadable(){
    const auto page=card()+card("456","PR投稿","説明","5千円未満");
    { Batch b; assert(!strcmp(load(b,page,page.size()),"OK") && b.used==2); }
    // 1. A different page. Any renamed part must not pass as an empty or uncontested board.
    for(auto name:{"c-searchItem-bordered","c-itemInfo_title","inner-budget","tile-proposalCount","あと","円","emphasis-proposalCount","remainingDays"}){
        Batch b;
        assert(!strcmp(load(b,swap(page,name,"renamed"),swap(page,name,"renamed").size()),"FORMAT"));
    }
    { Batch b; const std::string other="<html><p>メンテナンス中</p></html>"; assert(!strcmp(load(b,other,other.size()),"FORMAT")); }
    // 2. A connection cut anywhere, even after complete cards, is never accepted.
    for(size_t cut=0;cut<page.size();cut+=13){ Batch b; assert(!strcmp(load(b,page,cut),"TIMEOUT")); }

    Book b;
    char line[80];
    b.lastRead(line,sizeof line);
    assert(!strcmp(line,"前の一覧はまだありません") && b.wait()==900);
    Lead l; l.id=9; l.kind=COPY; l.days=3; l.seen=1800000000; l.ceiling=5000;
    assert(b.add(l));
    b.checked=20; b.refreshAt=1800000000+Book::period;
    const Row before=b.rows[0];
    const uint32_t minutes[]={15,30,60,120,240,360,360,360};
    for(auto m:minutes){
        b.settle("FORMAT");
        assert(b.wait()==m*60 && b.checked==20 && b.refreshAt==1800000900 && b.rows[0].lead.id==before.lead.id && b.rows[0].seq==before.seq);
    }
    assert(!b.settle("FORMAT") && b.failures==Book::steps);
    b.lastRead(line,sizeof line);
    assert(!strcmp(line,"1/15 17:00 の一覧 20件"));
    // Local causes are shown as unread but keep the interval. A stop is not a failure.
    b.failures=2;
    for(auto s:{"WIFI","CLOCK","RADIO","SET WIFI","RAM","STOP","CACHED","WAIT"}) assert(!b.settle(s) && b.failures==2);
    for(auto s:{"WIFI","CLOCK","FORMAT","TIMEOUT","HTTP"}) assert(Book::blocked(s));
    for(auto s:{"STOP","CACHED","WAIT","OK","LOCAL"}) assert(!Book::blocked(s));
    // Even after a wide interval a local cause retries in 15 minutes; the site does not.
    b.failures=6;
    for(auto s:{"WIFI","CLOCK","RADIO","SET WIFI","RAM"}) assert(b.rest(s,1800000000)==900);
    for(auto s:{"TLS","CONNECT","HTTP","FORMAT","LENGTH","TIMEOUT","STOP"}) assert(b.rest(s,1800000000)==21600);
    b.failures=2;
    // The interval survives a restart, and one good read restores 15 minutes.
    memset(flash,0xff,sizeof flash);
    Job j{};
    Store s;
    assert(s.restore(j));
    s.workState.book=b;
    assert(s.saveBook(j));
    Store again;
    assert(again.restore(j) && again.workState.book.failures==2 && again.workState.book.wait()==1800);
    const Book &kept=again.workState.book;
    kept.lastRead(line,sizeof line);
    assert(!strcmp(line,"1/15 17:00 の一覧 20件") && kept.rows[0].lead.id==9);
    assert(b.settle("OK") && !b.failures && b.wait()==900 && !b.settle("OK"));
    b.failures=200; b.mend(); assert(!b.failures);
    // 3. Clock: unset never reads; within 15 minutes waits; a clock corrected backwards does not block.
    assert(!strcmp(b.gate(0),"CLOCK") && !strcmp(b.gate(1767225599),"CLOCK"));
    assert(!strcmp(b.gate(1800000000),"CACHED") && !b.gate(1800000900) && !b.gate(1790000000));
    // The clock may move between the check and the reply. The wait stays 1 to 900 seconds.
    assert(b.rest("CACHED",1800000300)==600 && b.rest("CACHED",1800000900)==1 && b.rest("CACHED",1900000000)==1);
    assert(b.rest("CACHED",1790000000)==900 && b.rest("CACHED",0)==900 && b.rest("OK",0)==900);
}
// Only a listed venue whose page form this device knows is read (R-mii-hardware-01, 15).
static void venueTable(){
    const Venue *v=readable(venues,sizeof venues/sizeof *venues);
    assert(v && !strcmp(v->id,"coconala-requests") && !strcmp(v->list,"/requests"));
    assert(!readable(venues,0) && !readable(nullptr,0));
    const char *list="/requests";
    const Venue refused[]={{"coconala-requests",READ_NONE,list},{"coconala-requests",READ_API,list},{"coconala-requests",READ_MAIL,list},
        {"crowdworks-jobs",READ_PAGE,"https://crowdworks.jp/public/jobs"},{"coconala-requests",READ_PAGE,"http://coconala.com/requests"},
        {"coconala-requests",READ_PAGE,"https://coconala.com.example/requests"},{"coconala-requests",READ_PAGE,"https://coconala.com/requests"},{"coconala-requests",READ_PAGE,"//example.com/requests"},
        {"coconala-requests",READ_PAGE,"@example.com/"},{"coconala-requests",READ_PAGE,""},{"coconala-requests",READ_PAGE,nullptr},{nullptr,READ_PAGE,list}};
    for(auto &row:refused) assert(!readable(&row,1));
    assert(!readable(refused,sizeof refused/sizeof *refused));
    const Venue mixed[]={refused[3],refused[1],venues[0]};
    assert(readable(mixed,3)==&mixed[2]);
    // No venue to read is local: shown as unread, never counted as a site failure.
    Book b; b.failures=3;
    assert(Book::blocked("VENUE") && !b.settle("VENUE") && b.failures==3 && b.rest("VENUE",1800000000)==900);
}
// J on the overview. Without the owner flag only the development lead can appear.
static void trial(){
#ifdef NOAH_OWNER_PROTOTYPE
    assert(ownerTrial);
    for(unsigned i=0;i<5;i++) assert(nextScenario(i,true)==(i+1)%5);
    for(unsigned i=0;i<4;i++) assert(nextScenario(i,false)==(i+1)%4);
#else
    assert(!ownerTrial);
    for(unsigned i=0;i<5;i++) assert(!nextScenario(i,false) && nextScenario(i,true)==(i?0u:4u));
#endif
}
int main(){
    trial();
    venueTable();
    unreadable();
    auto ten=plan(10);
    assert(goalYen==700000 && ten.price==80000 && ten.margin==39800 && ten.orders==18 && ten.proposals==180);
    assert(plan(8).orders==23 && plan(1).proposals==5470 && !plan(11).orders && !plan(0).orders);
    assert(match("台本完備・声優募集")==NONE && match("動画台本")==SCRIPT);
    Lead candidate{}; bool development=false;
    assert(parseLead("copy 123 80000 3 6 1800000000",candidate,development));
    assert(!development && candidate.id==123 && candidate.count==3 && candidate.kind==COPY);
    assert(parseLead("dev 456 1000000 216 8 1800000000",candidate,development) && development);
    for(auto bad:{"dev 0 40000 1 6 1800000000","dev 01 40000 1 6 1800000000","unknown 1 2 3 4 1800000000",
                  "copy 1 -1 3 4 1800000000","copy 1 80000 1 0 1800000000","copy 1 80000 1 2 0",
                  "copy 1 80000 1 2 1800000000 extra","copy 1 80000 1 2","dev 1 2 65536 2 1800000000",
                  "copy 1 80000 1 2 9999999999","copy 1  80000 1 2 1800000000"})
        assert(!parseLead(bad,candidate,development));

    const auto html=card()+card("456","PR投稿","説明","5千円未満")+card("901","動画台本","AI使用禁止")+
        card("123#invalid")+card("998","PR投稿","説明","見積り希望")+card("555","応募代行");
    for(unsigned chunk=1;chunk<=511;chunk+=7) {
        Batch b; Parser parser(b,1800000000);
        for(size_t i=0;i<html.size();i+=chunk) parser.feed(html.data()+i,std::min<size_t>(chunk,html.size()-i));
        assert(b.read==6 && b.used==2 && b.found[0].id==123 && b.found[1].id==456);
        assert(b.found[0].ceiling==30000 && b.found[1].ceiling==4999);
        assert(b.found[0].kind==COPY && b.found[1].kind==SOCIAL && b.found[1].days==3);
    }
    assert(balance(COPY)==1220 && balance(SCRIPT)==2240);
    memset(flash,0xff,sizeof flash);
    Store old; Job j{};
    assert(old.restore(j));
    old.agent.id=87; old.team.registered=true;
    old.team.live.checked=312;
    assert(old.save(j));
    Store s;
    assert(s.restore(j) && !s.activeBook() && s.team.live.checked==312);
    auto &b=s.workState.book;
    for(unsigned i=1;i<=6;i++) {
        Lead l; l.kind=Kind(i); l.days=4; l.seen=1800000000; l.id=i;
        l.ceiling=5000; assert(b.add(l) && !b.add(l));
    }
    assert(!b.step(true) && b.waiting()==6);
    b.enabled=true;
    assert(b.brief(COPY,"timer|starts at a touch") && b.brief(SOCIAL,"カップ|取っ手がたためます"));
    assert(!b.brief(QA,"x|x") && !b.brief(COPY,"foo|x|y") && !b.brief(COPY,"a|"));
    assert(s.saveBook(j));
    for(unsigned i=0;i<16;i++) assert(b.step(true));
    assert(b.total==8 && !b.waiting() && !b.step(true));
    assert(!b.brief(COPY,"timer|starts at a touch"));
    for(auto &r:b.rows) {
        assert(r.stage==REVIEW && r.detached);
        char lines[3][80]; size_t pos=0;
        unsigned pages=0;
        do { pos=wrap(r.draft,pos,lines); ++pages; assert(pages<=8); } while(pos);
    }
    interruptWrite=true;
    assert(!s.saveBook(j));
    interruptWrite=false;
    Store recovered;
    assert(recovered.restore(j) && recovered.workState.book.waiting()==8);
    assert(s.saveBook(j));
    Store after;
    assert(after.restore(j) && after.workState.book.total==8 && after.team.live.checked==312 && after.agent.id==87);
    const std::string name(36,'a'),fact(63,'b');
    assert(b.brief(COPY,(name+"|"+fact).c_str()) && b.step(false) && b.step(false) && b.total==9);
    auto lead=b.rows[0].lead;
    for(unsigned i=7;i<61;i++){lead.id=i; assert(b.add(lead)); assert(b.step(false) && b.step(false));}
    lead.id=1;
    assert(!b.add(lead) && b.total==63 && b.rows[7].lead.kind==SOCIAL);
    flash[4096+512+48]^=1;
    Store fallback;
    assert(fallback.restore(j) && fallback.workState.book.total==0 && fallback.workState.book.waiting()==8);
}
