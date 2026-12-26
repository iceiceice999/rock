#pragma once
#include <math.h>
#include <stdint.h>
#ifdef ARDUINO
#include <M5Unified.h>
#endif

// One gesture per visit to the selection screen. No background task, raw
// sample log, persistent calibration or connection to the confirmation key.
class LessonSense {
    struct Vector { float x,y,z; };
    Vector origin{},anchor{};
    bool active=false,started=false,level=false;
    uint32_t lastPoll=0,lastFresh=0,since=0;
    unsigned samples=0;
    int candidate=0;

    static float norm2(Vector v) { return v.x*v.x+v.y*v.y+v.z*v.z; }

    // The ADV's +X points to the right, +Y toward the screen, +Z out
    // of the face. Lowering the left edge raises +X. The third gesture
    // raises the screen edge; translation alone cannot measure height.
    int classify(Vector a) const {
        if(!level) return fabsf(a.x)<.17f && fabsf(a.y)<.17f && a.z>.85f ? 4 : 0;
        const float x=a.x-origin.x,y=a.y-origin.y;
        if(a.z<0) return 0;
        if(fabsf(y)<.24f) {
            if(x>.5f || (candidate==1 && x>.4f)) return 1;
            if(x<-.5f || (candidate==2 && x<-.4f)) return 2;
        }
        if(fabsf(x)<.24f && (y>.5f || (candidate==3 && y>.4f))) return 3;
        return 0;
    }

    int sample(uint32_t now,Vector a,Vector gyro) {
        const float g2=norm2(a);
        // Require near-gravity acceleration and slow rotation throughout
        // each dwell. Compare against its first sample to reject slow drift.
        const bool still=g2>=.81f && g2<=1.21f && norm2(gyro)<=18.f*18.f;
        const int next=still ? classify(a) : 0;
        if(!next) { candidate=0; return 0; }
        if(candidate!=next || norm2({a.x-anchor.x,a.y-anchor.y,a.z-anchor.z})>.09f*.09f) {
            candidate=next;
            anchor=a;
            if(!level) origin=a;
            since=now;
            samples=1;
            return 0;
        }
        ++samples;
        if(!level) {
            const float n=float(samples);
            origin.x+=(a.x-origin.x)/n;
            origin.y+=(a.y-origin.y)/n;
            if(samples>=18 && now-since>=750) {
                level=true;
                candidate=0;
            }
        } else if(samples>=14 && now-since>=550) {
            end();
            return next;
        }
        return 0;
    }

public:
#ifndef ARDUINO
    struct Mock {
        bool present=false,fresh=true;
        float x=0,y=0,z=1,gx=0,gy=0,gz=0;
    };
    static Mock &mock() { static Mock imu; return imu; }
#endif
    bool begin() {
        end();
#ifdef ARDUINO
        // M5Cardputer.begin(cfg) already initialized the shared internal bus.
        active=M5.getBoard()==m5::board_t::board_M5CardputerADV &&
               M5.Imu.getType()==m5::imu_t::imu_bmi270;
#else
        active=mock().present;
#endif
        return active;
    }
    bool ready() const { return level; }
    void end() { *this=LessonSense{}; }
    int poll(uint32_t now) {
        if(!active || (started && now-lastPoll<25)) return 0;
        if(!started) { lastFresh=now; started=true; }
        lastPoll=now;
        if(now-lastFresh>=500) { end(); return -1; }
        if(now-lastFresh>100) { level=false; candidate=0; }
#ifdef ARDUINO
        const unsigned need=m5::IMU_Class::sensor_mask_accel | m5::IMU_Class::sensor_mask_gyro;
        if((M5.Imu.update() & need)!=need) return 0; // Do not dwell on stale data.
        const auto &data=M5.Imu.getImuData();
        const Vector a{data.accel.x,data.accel.y,data.accel.z};
        const Vector gyro{data.gyro.x,data.gyro.y,data.gyro.z};
#else
        const auto &imu=mock();
        if(!imu.present || !imu.fresh) return 0;
        const Vector a{imu.x,imu.y,imu.z},gyro{imu.gx,imu.gy,imu.gz};
#endif
        lastFresh=now;
        return sample(now,a,gyro);
    }
};
