"""Start a keyless Wi-Fi probe. USB is silent until the firmware reports back."""
import argparse
import sys
import time
from pathlib import Path
import serial
from serial.tools.list_ports import comports

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared import state, once

parser = argparse.ArgumentParser()
parser.add_argument('--serial',required=True)
args = parser.parse_args()
device, = [p.device for p in comports() if (p.vid,p.pid,p.serial_number)
           == (0x303a,0x1001,args.serial)]
with serial.Serial(None,115200,timeout=.2,write_timeout=1,exclusive=True) as port:
    port.dtr=port.rts=False
    port.port=device
    port.open()
    for _ in range(24):
        try:
            once(port,'NET STATE','NET 0 ')
            break
        except TimeoutError:
            continue
    else:
        raise TimeoutError('boot')
    before=state(port)
    print('before',before,flush=True)
    assert before['running']==[1,1,1]
    start=time.monotonic()
    port.write(b'NET TEST\n')
    while time.monotonic()-start<75:
        line=port.readline(256)
        if line.startswith(b'NET UNAVAILABLE'):
            raise RuntimeError('check C, home screen and Wi-Fi settings')
        if line.startswith(b'NET 0 ') and line.split()[5]!=b'0':
            break
        if line.startswith(b'NET 0 ') and any(x in line for x in (b'WIFI',b'CLOCK',b'ERROR',b'RADIO')):
            break
    else:
        line=once(port,'NET STATE','NET 0 ').encode()
    print('probe',line.strip().decode(),round(time.monotonic()-start,2),'seconds')
    after=state(port)
    print('after',after)
    assert after['running']==before['running'] and after['radio']==0
    assert all(after[k]>before[k] for k in ('timer','sensor','compute'))
    assert line.split()[1:5]==[b'0',b'1',b'1',b'1']
    assert line.split()[5] in (b'401',b'200',b'403')
    print('Wi-Fi and HTTPS transport verified; no authenticated submission or claim')
