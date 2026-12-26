#pragma once
#include <cstdint>
#include <string>

// Record the latest screen and complete USB lines, with no real I/O.
struct Keys {
    bool enter=false,del=false,space=false;
    std::string word;
};
struct {
    struct {
        Keys value;
        Keys &keysState() { return value; }
        bool isKeyPressed(char c) { return value.word.find(c)!=std::string::npos; }
        unsigned isPressed() { return value.enter+value.del+value.space+value.word.size(); }
    } Keyboard;
    struct {
        std::string text;
        void fillScreen(int) { text.clear(); }
        void print(const char *s) { text+=s; }
        void drawString(const char *s,int,int) { text+=s; text+='\n'; }
        int width() { return 240; }
        int height() { return 135; }
        int textWidth(const char *s) {
            int width=0;
            for(;*s;++s) if((*s&0xc0)!=0x80) width+=uint8_t(*s)<128?8:16;
            return width;
        }
        int getRotation() { return 0; }
        void setTextColor(int,int) {}
        void setFont(int*) {}
        void drawFastHLine(int,int,int,int) {}
        void setCursor(int,int) {}
        void setTextWrap(bool) {}
        void fillRect(int,int,int,int,int) {}
        void setRotation(int) {}
        void setBrightness(int) {}
        void setSwapBytes(bool) {}
        void pushImage(int,int,int,int,uint16_t*) {}
        void waitDisplay() {}
    } Display;
    struct {
        bool on=false,canRecord=false;
        int calls=0;
        void (*generate)(int16_t*,int)=nullptr;
        bool begin() { calls=0; on=canRecord; return on; }
        void end() { on=false; }
        bool record(int16_t *data,int n,int frequency) {
            if(!on || n!=800 || frequency!=16000 || !generate) return false;
            generate(data,calls++);
            return true;
        }
        bool isRecording() { return false; }
        bool isEnabled() { return false; }
    } Mic;
    struct {
        bool begin() { return false; }
        void end() {}
        bool tone(int,int) { return false; }
        void setVolume(int) {}
        int isPlaying(int=0) { return 0; }
        bool playRaw(int8_t*,size_t,int,bool,int,int) { return false; }
    } Speaker;
    void update() {}
    template<class Config> void begin(Config) {}
} M5Cardputer;
namespace fonts { int lgfxJapanGothic_16; }
struct {
    struct Configuration { bool internal_spk; };
    Configuration config() { return {}; }
    int getBoard() { return 0; }
} M5;
struct {
    std::string lines;
    void println(const char *s="") { lines+=s; lines+='\n'; }
    template<class... Args> void printf(const char*,Args...) {}
    void setTimeout(int) {}
    size_t readBytes(char*,size_t) { return 0; }
    size_t write(uint8_t*,size_t) { return 0; }
} Serial;
