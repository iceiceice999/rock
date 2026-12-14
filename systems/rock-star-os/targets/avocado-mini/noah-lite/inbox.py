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
    for _ in range(30):
        time.sleep(.2)
        pending.extend(port.read_all())
        while b'\n' in pending:
            line, _, pending = pending.partition(b'\n')
            if line.startswith(b'MII '):
                return line.strip().decode('ascii')
    raise TimeoutError('マイコンからの応答がありません')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True)
    parser.add_argument('command', choices=['wifi','run','state','clear'])
    parser.add_argument('run_id', nargs='?')
    args = parser.parse_args()
    if args.command == 'wifi':
        if not sys.stdin.isatty():
            raise SystemExit('端末から直接入力してください')
        print("Wi-Fi名は手元の画面に表示します。パスワードは非表示です。")
        print("2.4 GHz用の名前を正確に入力し、設定後はこのウィンドウを閉じてください。")
        ssid = input('Wi-Fi名 (SSID): ').encode()
        key = getpass('Wi-Fi password: ').encode()
        if not (1 <= len(ssid) <= 32 and 8 <= len(key) <= 63) or b'\0' in ssid+key:
            raise SystemExit('長さを確認してください')
        cmd = f'MII WIFI {ssid.hex()} {key.hex()}'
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
        answer = exchange(port,cmd.encode())
        print(answer)
        if args.command=='wifi' and answer!='MII CONFIGURED':
            raise SystemExit('設定は完了していません')
        if args.command=='run' and not answer.startswith('MII STATE 1 '+args.run_id+' '):
            raise SystemExit('Wi-Fi設定と本体の状態を確認してください')


if __name__ == '__main__':
    main()
