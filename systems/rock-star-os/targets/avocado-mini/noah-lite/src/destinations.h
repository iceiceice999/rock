#pragma once
#include <string.h>

// Agent の仕事の行き先の表。端末から外へ出る通信は、この表の行を通してだけ出る。
// ホスト名と URL の頭を、ほかのファイルに書かない（tests/noah-cardputer.test.mjs が確かめる）。
// 行を足すと、端末が通信する相手が増える。位置を調べるための行き先は足さない。
// 今は試験の中だけ（R-esim-design-04・R-esim-design-14）。端末の eSIM と、端末が配る Wi-Fi は、まだ使えない。
// 仮の決め: 表に無い行き先へ出ない事と、回線が eSIM の時に Eve・Noah の受け口だけを使う事。
namespace destinations {
enum class Work { Noah, Requests, Trial, Clock };
enum class Line { Wifi, Esim };
struct Destination { const char *host; Work work; bool readOnly; };
static const Destination table[]={
    {"avoado.si",Work::Noah,false},           // Eve・Noah の受け口（みんなの計算の照会・依頼・提供）
    {"coconala.com",Work::Requests,true},     // 公開の募集の一覧
    {"api.github.com",Work::Trial,true},      // 公開試験の結果
    {"time.cloudflare.com",Work::Clock,true}, // 時刻合わせ（証明書の期限を確かめるため）
    {"time.google.com",Work::Clock,true},     // 時刻合わせの予備
};
// 今の Cardputer に eSIM の回線は無い。回線を持つ端末では、ここを実際の回線に替える。
static const Line currentLine=Line::Wifi;

// つなぐ前の判定。表に無いホスト、読むだけの行への書き込み、
// eSIM の時の Eve・Noah の受け口以外を断る（eSIM ではサーバー側が代わりに読む。仮の決め）。
static inline bool permitted(const char *host,bool write=false,Line line=currentLine) {
    if(!host) return false;
    for(const Destination &d:table)
        if(!strcmp(d.host,host))
            return !(write && d.readOnly) && (line==Line::Wifi || d.work==Work::Noah);
    return false;
}
// 同じ仕事の index 番目のホスト。無ければ nullptr。
static inline const char *hostOf(Work work,int index=0) {
    for(const Destination &d:table) if(d.work==work && index--==0) return d.host;
    return nullptr;
}
template<class Text> static Text origin(Work work) {
    const char *host=hostOf(work);
    return host ? Text("https://")+host : Text("");
}
// HTTPS の唯一の出口。path は「/」で始まる物だけ（ホスト名の書き足しを防ぐ）。
template<class Http,class Tls,class Text>
static bool open(Http &http,Tls &tls,Work work,const Text &path,bool write=false,Line line=currentLine) {
    if(path[0]!='/' || !permitted(hostOf(work),write,line)) return false;
    return http.begin(tls,origin<Text>(work)+path);
}
// configTime に渡す時刻サーバー。断る時は nullptr（問い合わせ先なし）。
static inline const char *timeServer(int index,Line line=currentLine) {
    const char *host=hostOf(Work::Clock,index);
    return permitted(host,false,line) ? host : nullptr;
}
// 受け取ったリンクが、その仕事のホストの物なら、パスの所を返す。ほかはそのまま返す。
static inline const char *pathOf(Work work,const char *link) {
    static const char scheme[]="https://";
    const char *host=hostOf(work);
    const size_t head=sizeof scheme-1;
    if(!host || strncmp(link,scheme,head) || strncmp(link+head,host,strlen(host))) return link;
    return link+head+strlen(host);
}
}
