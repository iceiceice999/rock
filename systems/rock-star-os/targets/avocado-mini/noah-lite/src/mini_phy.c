// ESP-IDF 4.4's inline USB PHY helpers require C for volatile register access.
#include <hal/usb_phy_ll.h>
void mini_restore_serial(void) {
    usb_phy_ll_int_jtag_enable(&USB_SERIAL_JTAG);
}
