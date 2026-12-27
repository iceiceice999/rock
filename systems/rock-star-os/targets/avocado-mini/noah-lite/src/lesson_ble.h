#pragma once
#include <string.h>
#include "lesson_text.h"

#ifdef ARDUINO_ARCH_ESP32
#include <NimBLEDevice.h>
#include <esp_heap_caps.h>
#include <esp_random.h>
static_assert(!MYNEWT_VAL(BLE_STORE_CONFIG_PERSIST) && !MYNEWT_VAL(BLE_SM_LEGACY),
              "Only transient Secure Connections pairing is supported");
#endif

// One short draft per physical invitation. No audio, commands, approvals,
// storage or access to the UI from the BLE task.
class LessonBle
#ifdef ARDUINO_ARCH_ESP32
    : private NimBLEServerCallbacks, private NimBLECharacteristicCallbacks
#endif
{
    enum State { OFF, INVITED, PAIRING, RECEIVING, READY, FAILED };
    State state=OFF;
    bool shutdownFailed=false;
    uint16_t peer=0;
    uint32_t code=0;
    uint8_t expected=0, total=0, used=0;
    char draft[spoken::textBytes+1]{};

    // Only the main loop starts/stops the radio. The callbacks and the loop
    // share this small mailbox. Never call the BLE stack inside its lock.
#ifdef ARDUINO_ARCH_ESP32
    uint32_t completed=0;
    bool waitForAck=false;
    portMUX_TYPE gate=portMUX_INITIALIZER_UNLOCKED;
    struct Guard {
        portMUX_TYPE &mux;
        explicit Guard(LessonBle &link):mux(link.gate) { portENTER_CRITICAL(&mux); }
        ~Guard() { portEXIT_CRITICAL(&mux); }
    };
#else
    struct Guard { explicit Guard(LessonBle &) {} };
#endif
    void clear(State next) {
        memset(draft,0,sizeof draft);
        expected=total=used=0;
        state=next;
    }

#ifndef ARDUINO_ARCH_ESP32
public: // The native harness can supply the same events without a radio.
#endif
    void joined(uint16_t handle) {
        Guard guard(*this);
        if(state!=INVITED) {
            if(state!=OFF) clear(FAILED);
            return;
        }
        peer=handle;
        state=PAIRING;
    }
    void checked(uint16_t handle,bool secure) {
        Guard guard(*this);
        if(state!=PAIRING && state!=RECEIVING) return;
        if(handle!=peer || !secure) clear(FAILED);
        else state=RECEIVING;
    }
    void disconnected(uint16_t handle) {
        Guard guard(*this);
        // The phone can disconnect immediately after the last write response.
        if(handle!=peer) return;
        if(state==PAIRING || state==RECEIVING) clear(FAILED);
#ifdef ARDUINO_ARCH_ESP32
        waitForAck=false;
#endif
    }
    void receive(uint16_t handle,bool secure,const uint8_t *data,size_t count) {
        Guard guard(*this);
        if(state==OFF || state==FAILED || state==READY) return;
        // The payload may split a UTF-8 code point. Validate only when whole.
        if(state!=RECEIVING || handle!=peer || !secure || !data || count<3 || count>20 ||
           data[0]!=expected || data[1]>spoken::textBytes || (used && total!=data[1]) ||
           used+count-2>data[1]) {
            clear(FAILED);
            return;
        }
        total=data[1];
        ++expected;
        memcpy(draft+used,data+2,count-2);
        used+=count-2;
        if(used==total) {
            state=READY;
#ifdef ARDUINO_ARCH_ESP32
            completed=millis();
            waitForAck=true;
#endif
        }
    }

#ifdef ARDUINO_ARCH_ESP32
    static bool trusted(const NimBLEConnInfo &info) {
        return info.isEncrypted() && info.isAuthenticated() && !info.isBonded() && info.getSecKeySize()==16;
    }
    void onConnect(NimBLEServer *,NimBLEConnInfo &info) override {
        joined(info.getConnHandle());
    }
    void onDisconnect(NimBLEServer *,NimBLEConnInfo &info,int) override {
        disconnected(info.getConnHandle());
    }
    uint32_t onPassKeyDisplay() override { return code; }
    void onConfirmPassKey(NimBLEConnInfo &info,uint32_t) override {
        NimBLEDevice::injectConfirmPasskey(info,false);
    }
    void onAuthenticationComplete(NimBLEConnInfo &info) override {
        if(!trusted(info)) disconnected(info.getConnHandle());
    }
    void onRead(NimBLECharacteristic *,NimBLEConnInfo &info) override {
        checked(info.getConnHandle(),trusted(info));
    }
    void onWrite(NimBLECharacteristic *characteristic,NimBLEConnInfo &info) override {
        auto packet=characteristic->getValue();
        receive(info.getConnHandle(),trusted(info),packet.data(),packet.size());
        const uint8_t blank[20]{};
        characteristic->setValue(blank,sizeof blank);
        if(packet.data()) packet.setValue(blank,packet.size());
    }
    bool advertise() {
        constexpr char name[]="Eve Note";
        static_assert(3+18+2+sizeof name-1<=BLE_HS_ADV_MAX_SZ,"BLE name would be cut off");
        code=100000+esp_random()%900000;
        // A new random static address for each invitation, with no saved bonds.
        uint8_t address[6];
        esp_fill_random(address,sizeof address);
        address[5]|=0xc0;
        if(!NimBLEDevice::setOwnAddr(address) ||
           !NimBLEDevice::setOwnAddrType(BLE_OWN_ADDR_RANDOM)) return false;
        NimBLEDevice::setSecurityIOCap(BLE_HS_IO_DISPLAY_ONLY);
        NimBLEDevice::setSecurityAuth(false,true,true);
        NimBLEDevice::setSecurityPasskey(code);
        auto *server=NimBLEDevice::createServer();
        if(!server) return false;
        server->setCallbacks(this,false);
        server->advertiseOnDisconnect(false);
        const char *serviceId="575ef811-4281-4d8c-9187-e56e93ff7970";
        auto *service=server->createService(serviceId);
        if(!service) return false;
        auto *input=service->createCharacteristic("575ef812-4281-4d8c-9187-e56e93ff7970",
            NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC | NIMBLE_PROPERTY::WRITE_AUTHEN,20);
        // The phone first reads the protocol version to trigger passkey entry,
        // before the user chooses to send any content.
        auto *version=service->createCharacteristic("575ef813-4281-4d8c-9187-e56e93ff7970",
            NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::READ_ENC | NIMBLE_PROPERTY::READ_AUTHEN,1);
        if(!input || !version) return false;
        version->setValue(uint8_t(1));
        version->setCallbacks(this);
        input->setCallbacks(this);
        auto *adv=NimBLEDevice::getAdvertising();
        return adv && adv->addServiceUUID(serviceId) && adv->setName(name) && adv->start(90000);
    }
#endif

public:
    bool begin() {
        if(code || shutdownFailed) return false;
#ifdef ARDUINO_ARCH_ESP32
        // Firmware links the destructive recovery function to a fail-closed stub.
        if(NimBLEDevice::isInitialized() ||
           heap_caps_get_free_size(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT)<80*1024 ||
           !NimBLEDevice::init("Eve Note")) return false;
        clear(INVITED);
        if(!advertise()) { end(); return false; }
#else
        clear(INVITED);
        code=123456;
        joined(1);
        checked(1,true);
#endif
        return true;
    }
    uint32_t passkey() const { return code; }
    // The UI owns the deadline and must call end on every exit, including Del.
    int poll(char (&out)[145]) {
        uint8_t length=0;
        {
            Guard guard(*this);
            if(state==OFF || state==FAILED) { memset(out,0,sizeof out); return -1; }
            if(state!=READY) return 0;
#ifdef ARDUINO_ARCH_ESP32
            // onWrite runs before the ATT response is queued. Let the peer
            // finish the exchange before the UI shuts the controller down.
            if(waitForAck && uint32_t(millis()-completed)<500) return 0;
#endif
            length=used;
            memcpy(out,draft,sizeof draft);
            clear(OFF);
        }
        if(spoken::printableText(out,length)) return 1;
        memset(out,0,sizeof out);
        return -1;
    }
    bool end() {
        if(!code) return !shutdownFailed;
        {
            Guard guard(*this);
            clear(OFF);
        }
#ifdef ARDUINO_ARCH_ESP32
        if(NimBLEDevice::isInitialized()) {
            NimBLEDevice::stopAdvertising();
            shutdownFailed=!NimBLEDevice::deinit(true);
            NimBLEDevice::setSecurityPasskey(0);
        }
#endif
        code=0;
        return !shutdownFailed;
    }
};
