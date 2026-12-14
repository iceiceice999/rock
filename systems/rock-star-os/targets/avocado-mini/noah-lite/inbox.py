"""Configure a USB-attached Cardputer. Secrets are never command-line arguments."""
import argparse
from getpass import getpass
import re
import sys
import time
from serial import Serial
from serial.tools.list_ports import comports


def exchange(port, command):
    for _ in range(8):
        port.write(b'EVE PING\n')
        time.sleep(.45)
        if any(line.startswith(b'EVE READY ') for line in port.read_all().splitlines()):
            break
    else:
        raise TimeoutError('端末の起動を確認できません')
    port.write(command + b'\n')
    pending = bytearray()
    for _ in range(75):
        time.sleep(.2)
        pending.extend(port.read_all())
        while b'\n' in pending:
            line, _, pending = pending.partition(b'\n')
            if line.startswith(b'MII '):
                return line.strip().decode('ascii')
    raise TimeoutError('マイコンからの応答がありません')


def choose_home(port):
    print('本体で2.4GHzのWi-Fiを探しています…')
    for _ in range(20):
        reply = exchange(port, b'MII NAMES')
        if reply != 'MII BUSY':
            break
        time.sleep(2)
    if not re.fullmatch(r'MII NAMES(?: [0-9a-f]{2,64})*', reply):
        raise SystemExit('検索できませんでした。設定は変更していません。')
    names = list(dict.fromkeys(bytes.fromhex(h) for h in reply.split()[2:]))
    print('\033[?1049h\033[2J\033[H', end='', flush=True)
    try:
        print('自宅のWi-Fiを選択してください。先頭ほど電波が強い候補です。')
        if len(names)>12:
            prefix = input('自宅Wi-Fi名の一部を入力してReturn（空欄で全件）: ').casefold()
            names = [n for n in names if prefix in n.decode('utf8','replace').casefold()]
        for i, name in enumerate(names,1):
            if i>1 and (i-1)%12==0 and input('続きはReturn、ここから選ぶなら s: '):
                names = names[:i-1]
                break
            print(i, repr(name.decode('utf8','backslashreplace')))
        while True:
            value = input('自宅の番号 → Return（0で手入力、空欄で中止）: ').strip()
            if not value:
                raise SystemExit('変更なし')
            if value == '0':
                return input('自宅のWi-Fi名: ').encode()
            if value in map(str,range(1,len(names)+1)):
                selected = names[int(value)-1]
                print('選択中', repr(selected.decode('utf8','backslashreplace')))
                if input('自宅の名前なら Return、選び直す場合は b: ') == '':
                    return selected
    finally:
        print('\033[2J\033[?1049l', end='', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True)
    parser.add_argument('command', choices=['wifi','choose','run','state','clear'])
    parser.add_argument('run_id', nargs='?')
    args = parser.parse_args()
    if args.command in ('wifi','choose'):
        if not sys.stdin.isatty():
            raise SystemExit('端末から直接入力してください')
    elif args.command == 'run':
        if not re.fullmatch('[0-9]{8,16}', args.run_id or ''):
            raise SystemExit('実行番号を確認してください')
        cmd = 'MII RUN ' + args.run_id
    else:
        cmd = 'MII ' + args.command.upper()
    matches = [p.device for p in comports() if (p.vid,p.pid,p.serial_number)==(0x303a,0x1001,args.serial)]
    if len(matches)!=1:
        raise SystemExit('対象のCardputerを1台接続してください')
    with Serial(None,115200,timeout=.4,write_timeout=1,exclusive=True) as port:
        port.dtr = port.rts = False
        port.port = matches[0]
        port.open()
        if args.command in ('wifi','choose'):
            ssid = choose_home(port) if args.command == 'choose' else input('Wi-Fi名 (SSID): ').encode()
            key = getpass('Wi-Fi password: ').encode()
            if not (1 <= len(ssid) <= 32 and 8 <= len(key) <= 63) or b'\0' in ssid+key:
                raise SystemExit('長さを確認してください')
            cmd = f'MII WIFI {ssid.hex()} {key.hex()}'
        answer = exchange(port,cmd.encode())
        print(answer)
        if args.command in ('wifi','choose') and answer!='MII CONFIGURED':
            raise SystemExit('設定は完了していません')
        if args.command=='run' and not answer.startswith('MII STATE 1 '+args.run_id+' '):
            raise SystemExit('Wi-Fi設定と本体の状態を確認してください')


if __name__ == '__main__':
    main()
