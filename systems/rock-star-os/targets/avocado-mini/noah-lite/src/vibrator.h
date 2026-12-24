#pragma once
#include <driver/rmt.h>

// Optional U059 on Grove yellow (G2). A finite hardware waveform stops even
// while the main loop is blocked receiving a frame or streaming speech.
namespace vibrator {
static bool enabled=false;
static constexpr auto channel=RMT_CHANNEL_3;
static constexpr auto pin=GPIO_NUM_2;
static bool pulse() {
    if (!enabled || rmt_wait_tx_done(channel,0)!=ESP_OK) return false;
    // 1 us ticks. High portions carry 10 kHz at 50% duty, followed by idle low.
    static const rmt_item32_t burst[]={
        {{{30000,1,30000,1}}}, {{{30000,1,30000,1}}}, {{{30000,1,30000,1}}}, {{{1000,0,0,0}}}
    };
    return rmt_write_items(channel,burst,4,false)==ESP_OK;
}
static void off() {
    if (!enabled) return;
    enabled=false;
    rmt_tx_stop(channel);
    rmt_driver_uninstall(channel);
    pinMode(2,INPUT);
}
static bool arm() {
    rmt_config_t cfg=RMT_DEFAULT_CONFIG_TX(pin,channel);
    cfg.clk_div=80;
    cfg.tx_config.carrier_en=true;
    cfg.tx_config.carrier_freq_hz=10000;
    cfg.tx_config.carrier_duty_percent=50;
    cfg.tx_config.carrier_level=RMT_CARRIER_LEVEL_HIGH;
    cfg.tx_config.idle_output_en=true;
    cfg.tx_config.idle_level=RMT_IDLE_LEVEL_LOW;
    if (rmt_config(&cfg)!=ESP_OK || rmt_driver_install(channel,0,0)!=ESP_OK) {
        pinMode(2,INPUT);
        return false;
    }
    enabled=true;
    return true;
}
}
