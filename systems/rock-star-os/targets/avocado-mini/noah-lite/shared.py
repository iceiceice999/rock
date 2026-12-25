"""Exclusive USB transport. Never pass credentials to the board."""
import argparse
import json
from pathlib import Path
import secrets
import subprocess
import time

import serial
from serial.tools.list_ports import comports


def exchange(port, command, prefix='POOL '):
    # Status reads and request summaries are idempotent. Never repeat DATA in place.
    if command.startswith(('LOCAL ', 'POOL STATUS', 'POOL ASK ', 'POOL DONE ')):
        for _ in range(4):
            try:
                return once(port, command, prefix)
            except TimeoutError:
                port.write(b'\n')
        raise TimeoutError(command.split()[1])
    return once(port, command, prefix)


def once(port, command, prefix):
    time.sleep(.001)
    port.write((command+'\n').encode('ascii'))
    end = time.monotonic()+.23
    while time.monotonic() < end:
        line = port.readline(1024).decode('ascii', 'ignore').strip()
        if line in ('POOL BUSY', 'POOL REJECT'):
            raise RuntimeError(line)
        if line.startswith(prefix):
            fields = line.split()
            if fields[1:2] in (['SIG'], ['ACK']) and fields[2:3] != command.split()[2:3]:
                continue  # stale document response
            return line
    raise TimeoutError(command.split()[1])


def check(ok):
    if not ok:
        raise RuntimeError('unexpected Cardputer reply')


def attempt(port, doc, deadline):
    tag = '%08x' % (1+secrets.randbelow(0xffffffff))
    data = doc.encode('utf-16-be', 'surrogatepass')
    check(0 < len(data) <= 16384)
    check(exchange(port, f'POOL BEGIN {tag}') == f'POOL ACK {tag} 0')
    for i in range(0, len(data), 96):
        check(time.monotonic() < deadline)
        chunk = data[i:i+96]
        reply = exchange(port, f'POOL DATA {tag} {i//2} {chunk.hex()}')
        check(reply == f'POOL ACK {tag} {(i+len(chunk))//2}')
    reply = exchange(port, f'POOL END {tag} {len(data)//2}')
    check(reply.startswith(f'POOL SIG {tag} ') and len(reply.split()) == 4)
    return reply.split()[3]


def signature(port, doc, deadline):
    for _ in range(6):
        try:
            return attempt(port, doc, deadline)
        except TimeoutError as exc:
            print("retry", exc, flush=True)
            port.write(b'\n')
            port.reset_input_buffer()
    raise TimeoutError("document")


def state(port):
    a = exchange(port, 'LOCAL STATE', 'LOCAL STATE ').split()
    team = exchange(port, 'LOCAL LIST', 'AGENTS ').split()
    check(a[2] == team[1])
    return dict(sensor=int(a[4]), timer=int(team[4]), compute=int(team[10]),
                radio=int(a[-1]), running=[int(a[3]), int(team[3]), int(team[9])])


def run(port, args):
    for _ in range(15):
        try:
            status = once(port, 'POOL STATUS', 'POOL STATUS ')
            break
        except TimeoutError:
            continue
    else:
        raise TimeoutError('No pool firmware')
    check(status.split()[2] == '1')
    before = state(port)
    print('before', before, flush=True)
    script = Path(__file__).with_name('shared.mjs')
    with subprocess.Popen(['node', str(script), args.mode, args.request or '', *args.declarations],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
        for line in proc.stdout:
            msg = json.loads(line)
            try:
                if 'docs' in msg:
                    end = time.monotonic()+min(10000, msg['ms'])/1000
                    answer = [signature(port, doc, end) for doc in msg['docs']]
                elif 'done' in msg:
                    suffix = msg['done']
                    check(exchange(port, 'POOL DONE '+suffix, 'POOL DONE ') == 'POOL DONE '+suffix)
                    answer = True
                else:
                    tag = msg['ask']
                    reply = exchange(port, 'POOL ASK '+tag, 'POOL ASK ')
                    check(reply.startswith('POOL ASK '+tag+' '))
                    answer = int(reply.split()[3])
            except Exception as error:
                print(type(error).__name__, 'USB operation failed', flush=True)
                answer = None
            proc.stdin.write(json.dumps(answer)+'\n')
            proc.stdin.flush()
        check(proc.wait() == 0)
    after = state(port)
    status = exchange(port, 'POOL STATUS', 'POOL STATUS ')
    print('after', after, status)
    if args.mode == 'trial':
        check(before['running'] == after['running'] == [1, 1, 1])
        check(before['radio'] == after['radio'] == 0)
        check(all(after[k] > before[k] for k in ('sensor','timer','compute')))
        check(int(status.split()[4]) == 192 and int(status.split()[6]) >= 3)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--serial', required=True)
    parser.add_argument('mode', choices=['trial', 'offer', 'request'])
    parser.add_argument('--request')
    parser.set_defaults(declarations=[])
    for flag in ('--on-ac','--cool','--unmetered'):
        parser.add_argument(flag, action='append_const', dest='declarations', const=flag)
    args = parser.parse_args()
    device, = [p.device for p in comports() if (p.vid,p.pid,p.serial_number)
               == (0x303a,0x1001,args.serial)]
    with serial.Serial(None, 115200, timeout=.12, write_timeout=1, exclusive=True) as port:
        port.dtr = port.rts = False
        port.port = device
        port.open()
        run(port, args)
