#pragma once
// No motor is attached in the panel test.
enum { RMT_CHANNEL_3, GPIO_NUM_2, INPUT, RMT_CARRIER_LEVEL_HIGH, RMT_IDLE_LEVEL_LOW };
struct rmt_item32_t { struct { int fields[4]; } pulse; };
struct rmt_config_t {
    int clk_div;
    struct { bool carrier_en; int carrier_freq_hz, carrier_duty_percent, carrier_level, idle_output_en, idle_level; } tx_config;
};
inline rmt_config_t RMT_DEFAULT_CONFIG_TX(int,int) { return {}; }
inline int rmt_wait_tx_done(int,int) { return -1; }
inline int rmt_write_items(int,const rmt_item32_t*,int,bool) { return -1; }
inline int rmt_config(const rmt_config_t*) { return -1; }
inline int rmt_driver_install(int,int,int) { return -1; }
inline void rmt_tx_stop(int) {}
inline void rmt_driver_uninstall(int) {}
inline void pinMode(int,int) {}
