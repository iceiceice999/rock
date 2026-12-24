"""Manual Cardputer check. Stop the Mac bridge first and leave HOME idle."""
import argparse
import time
from serial import Serial
from serial.tools.list_ports import comports


def receive(port, prefix, seconds):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        line = port.readline().strip()
        if line.startswith(prefix):
            return line
    return b''


def check(port):
    time.sleep(2)
    port.reset_input_buffer()
    for _ in range(45):
        port.write(b'EVE PING\n')
        if not receive(port, b'EVE READY ', 1).startswith(b'EVE READY 24 240 135 0 '):
            continue
        port.write(b'MII STATE\n')
        status = receive(port, b'MII STATE ', 1).split()
        if status[:2] != [b'MII', b'STATE'] or len(status) < 5:
            continue
        print('Wi-Fi configured:', status[2] == b'1', 'Run retained:', status[3] != b'-')
        if status[4] == b'FETCH':
            time.sleep(1)
            continue
        port.write(b'EVE LOCALTEST\n')
        reply = receive(port, b'LOCAL START ', 2)
        if reply != b"LOCAL START 5":
            raise RuntimeError('Not idle or unsupported firmware')
        start = time.monotonic()
        # No Mac-side clocks drive the device, and no heartbeat is sent.
        result = receive(port, b'LOCAL DONE ', 8)
        elapsed = time.monotonic() - start
        print(result, round(elapsed, 2), 'seconds')
        if result != b'LOCAL DONE 0 1 0' or not 4.8 <= elapsed <= 6:
            raise RuntimeError('Unexpected test response')
        return
    raise RuntimeError('No idle Cardputer')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--serial', required=True)
    args = parser.parse_args()
    device, = [p.device for p in comports() if (p.vid, p.pid, p.serial_number)
               == (0x303a, 0x1001, args.serial)]
    with Serial(None, 115200, timeout=1, write_timeout=1, exclusive=True) as port:
        port.dtr = port.rts = False
        port.port = device
        port.open()
        check(port)
