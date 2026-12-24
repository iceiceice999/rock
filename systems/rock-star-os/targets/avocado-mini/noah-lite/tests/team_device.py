"""Exercise three built-in jobs on a dedicated board, leaving them all running."""
from serial import Serial
from serial.tools.list_ports import comports
import time
import argparse

parser = argparse.ArgumentParser()
parser.add_argument('--serial', required=True)
parser.add_argument('--inspect', action='store_true')
args = parser.parse_args()
device, = [p.device for p in comports() if (p.vid, p.pid, p.serial_number)
           == (0x303a, 0x1001, args.serial)]
with Serial(None, 115200, timeout=.45, write_timeout=1, exclusive=True) as port:
    port.dtr = port.rts = False
    port.port = device
    port.open()

    def ask(cmd):
        prefix = b'LOCAL STATE ' if cmd=='STATE' else b'AGENTS '
        port.reset_input_buffer()
        for _ in range(18):
            port.write(f'LOCAL {cmd}\n'.encode())
            time.sleep(.45)
            lines = [l for l in port.read_all().splitlines() if l.startswith(prefix)]
            if lines:
                reply = lines[-1].decode().split()
                print(cmd, *reply, flush=True)
                if cmd=='STATE':
                    assert reply[-1]=='0'
                    return list(map(int, reply[3:]))
                return list(map(int, reply[2:]))
        raise TimeoutError(cmd)

    print('sensor: running, samples, away, seq, radio',flush=True)
    print('team: seq, T, ticks, away, msLeft, rounds, rest, C, checked, away, primes, max',flush=True)
    if args.inspect:
        ask('STATE')
        ask('LIST')
    else:
        ask('A 1')
        ask('T 1')
        ask('C 1')
        for key in ('C','T','A'):
            ask(key+' 0')
            start=ask('LIST')
            sensor=ask('STATE')
            time.sleep(3)
            end=ask('LIST')
            final=ask('STATE')
            assert (start[8]==end[8]) == (key=='C')
            assert (start[4]==end[4]) == (key=='T')
            assert (sensor[1]==final[1]) == (key=='A')
            assert end[8]>=start[8] and end[2]>=start[2] and final[1]>=sensor[1]
            ask(key+' 1')
        a=ask('LIST')
        time.sleep(3)
        b=ask('LIST')
        assert b[1]==b[7]==ask('STATE')[0]==1 and b[8]>a[8] and b[2]>a[2]
        print('PASS independent pause and resume, radio off')
