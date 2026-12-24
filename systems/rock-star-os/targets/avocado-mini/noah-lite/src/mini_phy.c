// ESP-IDF 4.4's inline USB PHY helpers require C for volatile register access.
#include <hal/usb_phy_ll.h>
void mini_restore_serial(void) {
    usb_phy_ll_int_jtag_enable(&USB_SERIAL_JTAG);
}

#include <soc/usb_dwc_struct.h>
// The OTG host task calls this only after a successful host install.
// Reading HPRT has no side effects. Never write its interrupt flags.
unsigned mini_port_sample(void) {
    const usb_dwc_hprt_reg_t port = USB_DWC.hprt_reg;
    return port.prtconnsts | (port.prtena << 1);
}
