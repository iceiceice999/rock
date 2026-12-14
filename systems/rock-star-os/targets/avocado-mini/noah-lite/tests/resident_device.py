"""Start/stop or inspect the resident job with the Eve bridge temporarily stopped."""
from serial import Serial
from serial.tools.list_ports import comports
import time
import argparse

parser = argparse.ArgumentParser()
parser.add_argument('--serial', required=True)
parser.add_argument('action', choices=['state', 'start', 'stop'])
args = parser.parse_args()
device, = [p.device for p in comports() if (p.vid, p.pid, p.serial_number)
           == (0x303a, 0x1001, args.serial)]
with Serial(None, 115200, timeout=1, write_timeout=1, exclusive=True) as port:
    port.dtr = port.rts = False
    port.port = device
    port.open()
    time.sleep(2)
    port.reset_input_buffer()

    def state(action):
        for _ in range(50):
            port.write(f'LOCAL {action.upper()}\n'.encode())
            reply = port.readline().strip()
            if reply.startswith(b'LOCAL STATE '):
                print(reply.decode(), flush=True)
                return reply.split()
            if reply == b'LOCAL FAULT':
                raise RuntimeError('Storage or sensor not available')
            time.sleep(.4)
        raise TimeoutError('No resident response')

    first = state(args.action)
    if args.action == 'start':
        assert first[3] == b'1' and first[-1] == b'0'
        time.sleep(3.4)
        port.reset_input_buffer()
        second = state('state')
        assert second[2] == first[2] and int(second[4]) > int(first[4])
        assert second[-1] == b'0'
