"""A supervised trial. No credentials, raw CSI or network names leave the board."""
import argparse
import time
import serial
from serial.tools.list_ports import comports

def read(port, cmd='STATE'):
    for _ in range(6):
        port.write(('CSI '+cmd+'\n').encode())
        row=port.readline(256).decode('ascii','ignore').split()
        if len(row)>=8 and row[0]=='CSI' and all(x.isdecimal() for x in row[1:8]):
            return tuple(map(int,row[1:8]))
    raise TimeoutError('CSI '+cmd)

def observe(port,seconds):
    end=time.monotonic()+seconds
    begin=read(port)
    peak=0
    while time.monotonic()<end:
        time.sleep(.26)
        state=read(port)
        if state[0]!=3 or state[1]<begin[1]:
            raise RuntimeError('lost CSI')
        peak=max(peak,state[3])
    result=state[1]-begin[1], peak, state[5]-begin[5], state[6]-begin[6]
    print('frames peak events tones',*result,flush=True)
    if result[0]<seconds*6:
        raise RuntimeError('too few frames')
    return result

parser=argparse.ArgumentParser()
parser.add_argument('--serial',required=True)
args=parser.parse_args()
device,=[p.device for p in comports() if (p.vid,p.pid,p.serial_number)==(0x303a,0x1001,args.serial)]
with serial.Serial(None,115200,timeout=.35,write_timeout=1,exclusive=True) as port:
    port.dtr=port.rts=False
    port.port=device
    port.open()
    time.sleep(3)
    port.reset_input_buffer()
    try:
        print('Stay still during calibration',flush=True)
        read(port,'START')
        for _ in range(55):
            time.sleep(1)
            s=read(port)
            if s[0]==3:
                break
            if s[0] not in (1,2):
                raise RuntimeError('check display')
        else:
            raise TimeoutError('calibration')
        print('READY threshold',s[4],flush=True)
        input('Hold still and press Return to measure 15 seconds: ')
        quiet=observe(port,15)
        input('Press Return then walk across the link for 15 seconds: ')
        walk=observe(port,15)
        if quiet[2] or not walk[2] or not walk[3]:
            raise RuntimeError('inconclusive motion trial')
        print('Trial passed for these two windows only')
    finally:
        if read(port,'STOP')[0]!=0:
            raise RuntimeError('stop failed')
