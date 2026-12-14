"""Start/stop or inspect the resident job with the Eve bridge temporarily stopped."""
from serial import Serial, SerialException
from serial.tools.list_ports import comports
import time
import argparse

parser = argparse.ArgumentParser()
parser.add_argument('--serial', required=True)
parser.add_argument('action', choices=['state', 'start', 'stop', 'isolate30'])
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

    first = state('state' if args.action=='isolate30' else args.action)
    if args.action == 'isolate30':
        if first[3]!=b'1' or first[-1]!=b'0':
            raise RuntimeError('Start the agent and turn Wi-Fi off first')
        # Some macOS drivers keep a stale port listed throughout a pad shutdown.
        # Measure loss of responses as well as enumeration, without driving the job.
        port.reset_input_buffer()
        start = time.monotonic()
        port.write(b'LOCAL ISOLATE30\n')
        lost = False
        port.timeout = .35
        time.sleep(1)
        while time.monotonic()-start < 42:
            try:
                port.write(b'LOCAL STATE\n')
                time.sleep(.4)
                lines = port.read_all().splitlines()
            except (OSError, SerialException):
                lost = True
                print('USB port unavailable', flush=True)
                break
            if not any(l.startswith(b'LOCAL STATE ') for l in lines):
                lost = True
            elif lost and time.monotonic()-start > 27:
                print('USB response resumed', lines[-1][:60], flush=True)
                break
            time.sleep(.6)
        if not lost:
            raise RuntimeError('USB was responsive throughout')
        while time.monotonic()-start < 45:
            elapsed = time.monotonic()-start
            if elapsed >= 31 and any(p.serial_number == args.serial for p in comports()):
                print('Port listed after diagnostic', round(elapsed,2), flush=True)
                break
            time.sleep(.5)
        else:
            raise RuntimeError('Device unavailable after diagnostic')
        print('Check the next JSON receipt for actual USB-inactive samples.')
    if args.action == 'start':
        assert first[3] == b'1' and first[-1] == b'0'
        time.sleep(3.4)
        port.reset_input_buffer()
        second = state('state')
        assert second[2] == first[2] and int(second[4]) > int(first[4])
        assert second[-1] == b'0'
