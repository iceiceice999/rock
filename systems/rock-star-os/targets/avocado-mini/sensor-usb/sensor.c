#include <stdint.h>

/* ESP32-S3 v5.4.2 SoC registers. Run from the ROM loader, which owns USB. */
#define REG(address) (*(volatile uint32_t *)(address))
#define USB_DATA REG(0x60038000u)
#define USB_CONF REG(0x60038004u)
#define TEMP_CONTROL REG(0x60008850u)
#define TEMP_POWER REG(0x60008854u)
#define SENSOR_CLK REG(0x60008904u)
#define SENSOR_RESET REG(0x60008908u)
#define TEMP_CLOCK_BIT (1u << 29)
#define TEMP_FORCE_UP (3u << 22)
#define TEMP_SAMPLE (1u << 24)
#define TEMP_READY (1u << 8)
#define USB_RX_READY (1u << 2)
#define USB_TX_READY (1u << 1)

static uint32_t read_raw(void)
{
    TEMP_CONTROL |= TEMP_SAMPLE;
    for (unsigned attempts = 0; attempts < 1000000; ++attempts) {
        uint32_t value = TEMP_CONTROL;
        if (value & TEMP_READY) {
            TEMP_CONTROL &= ~TEMP_SAMPLE;
            return value & 0xffu;
        }
    }
    TEMP_CONTROL &= ~TEMP_SAMPLE;
    return 256u;
}

__attribute__((section(".entry"), noreturn))
void sensor_start(void)
{
    SENSOR_CLK |= TEMP_CLOCK_BIT;
    SENSOR_RESET &= ~TEMP_CLOCK_BIT;
    TEMP_POWER = (TEMP_POWER & ~(3u << 12)) | (1u << 12);
    TEMP_CONTROL |= TEMP_FORCE_UP;

    for (;;) {
        if ((USB_CONF & (USB_RX_READY | USB_TX_READY)) != (USB_RX_READY | USB_TX_READY)) {
            continue;
        }
        if ((USB_DATA & 0xffu) != 'T') {
            continue;
        }
        uint32_t raw = read_raw();
        USB_DATA = 'M';
        USB_DATA = (raw > 255u) ? 'E' : 'T';
        USB_DATA = raw & 0xffu;
        USB_DATA = (raw & 0xffu) ^ 0xffu;
        USB_CONF = 1u;
    }
}
