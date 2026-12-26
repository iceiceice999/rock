#pragma once
#include "../../src/word.h"
namespace hand { static Word current; }
namespace voicelink {
static bool allowed=false,running=false,stopped=false,delayReply=false;
static unsigned sends,runs;
static std::string recognized="英語に翻訳する係を作って",result="Hello",sentInput,sentInstruction;
static int status=200;
static bool provisioned() { return allowed; }
static bool start(uint8_t *audio,size_t bytes,const char *instruction,const char *input) {
    assert(inbox::busy && !running && allowed);
    if(audio) {
        assert(bytes>=4000 && bytes%400==0 && bytes<=64000);
        ++sends;
    } else {
        assert(bytes==0);
        ++runs;
        sentInstruction=instruction;
        sentInput=input;
    }
    running=true;
    stopped=false;
    return true;
}
static void cancel() { stopped=true; }
static bool finish(int &code,char (&out)[601]) {
    assert(running);
    if(delayReply) return false;
    running=false;
    code=stopped?0:status;
    snprintf(out,sizeof out,"%s",(sentInput.empty()?recognized:result).c_str());
    sentInput.clear();
    return true;
}
}
