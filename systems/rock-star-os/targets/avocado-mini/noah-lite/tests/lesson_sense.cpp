#include "../src/lesson_sense.h"
#include <assert.h>
#include <stdio.h>

int main() {
    LessonSense sense;
    auto &imu=LessonSense::mock();
    assert(!sense.begin());
    uint32_t now=0;
    auto tick=[&](){ return sense.poll(now+=25); };
    auto pose=[&](float x,float y,float z) {
        imu.x=x;
        imu.y=y;
        imu.z=z;
    };
    auto wait=[&](unsigned n) {
        while(n--) assert(tick()==0);
    };
    auto level=[&]() {
        pose(.02f,-.01f,1);
        wait(31);
        assert(sense.ready());
    };
    auto tilt=[&](int direction) {
        if(direction==1) pose(.60f,0,.80f);
        if(direction==2) pose(-.60f,0,.80f);
        if(direction==3) pose(0,.60f,.80f);
    };
    imu.present=true;
    for(int direction=1;direction<=3;direction++) {
        assert(sense.begin());
        tilt(direction);
        wait(80); // Entering the screen at a tilt never selects a rule.
        assert(!sense.ready());
        level();
        tilt(direction);
        wait(22);
        assert(tick()==direction);
        wait(80);
    }

    assert(sense.begin());
    pose(0,0,1);
    wait(30);
    assert(!sense.ready());
    imu.gz=45;
    wait(40);
    assert(!sense.ready());
    imu.gz=0;
    level();
    pose(.53f,.53f,.66f);
    wait(40); // diagonal
    pose(.64f,0,-.77f);
    wait(40); // face down
    pose(0,-.63f,.78f);
    wait(40); // screen lowered
    pose(0,0,.2f);
    wait(40); // negligible gravity
    pose(1.6f,0,.9f);
    wait(40); // shaking
    pose(NAN,0,.8f);
    wait(40);
    // Passing slowly through the target angle must not substitute for
    // stopping. Gyro readings here are below the rotation speed limit.
    for(int i=0;i<40;i++) {
        const float angle=.54f+.007f*i;
        imu.gy=16;
        pose(sinf(angle),0,cosf(angle));
        wait(1);
    }
    imu.gy=0;
    for(int i=0;i<120;i++) {
        tilt(1+(i&1));
        wait(2);
    }
    tilt(1);
    imu.gy=22;
    wait(50);
    imu.gy=0;
    wait(16);
    pose(0,0,1);
    wait(1);
    tilt(1);
    wait(15);
    sense.end();
    wait(40);
    assert(!sense.ready());

    // Allow some jitter below the entry threshold only after crossing it.
    assert(sense.begin());
    level();
    pose(.48f,0,.88f);
    wait(50);
    pose(.54f,0,.84f);
    wait(1);
    pose(.49f,0,.87f);
    wait(21);
    assert(tick()==1);

    // Missing samples cannot accumulate dwell time. Longer loss is terminal.
    assert(sense.begin());
    level();
    tilt(2);
    wait(20);
    imu.fresh=false;
    wait(5);
    assert(!sense.ready());
    imu.fresh=true;
    wait(30);
    level();
    imu.present=false;
    wait(19);
    assert(tick()==-1);
    assert(!sense.ready());
    imu.present=true;
    wait(80);
    assert(!sense.ready());

    // The elapsed time alone is insufficient when the loop is starved.
    assert(sense.begin());
    level();
    tilt(2);
    for(int i=0;i<9;i++) assert(sense.poll(now+=80)==0);
    now+=500;
    assert(sense.poll(now)==-1);

    // An interval spanning millis() rollover still needs independent samples.
    now=UINT32_MAX-900;
    assert(sense.begin());
    level();
    tilt(3);
    for(int i=0;i<500;i++) assert(sense.poll(now)==0);
    wait(22);
    assert(tick()==3);
    puts("BMI270 simulated level, three gestures, dwell, jitter, dropout and rollover OK");
}
