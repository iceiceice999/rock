"""Send a bounded public lead to the registered Cardputer. Never switch work on."""
import re
import subprocess
import sys
import time

from work_report import identity, query


def deliver(port, fields):
    data = ' '.join(fields)
    if not re.fullmatch(r'(copy|social|article|slides|script|qa|dev) [1-9][0-9]{0,8} [1-9][0-9]{0,7} [0-9]{1,5} [1-9][0-9]{0,2} [0-9]{10}', data):
        raise ValueError('invalid public lead')
    state = query(port, 'STATE')
    if len(state) != 13 or state[:4] != ['WORK', 'STATE', '1', '1'] or state[10] != '0' or state[-1] != 'UNVERIFIED':
        return 'held'
    reply = query(port, 'LEAD ' + data)
    if reply == ['WORK', 'KNOWN', fields[1]]:
        return 'known'
    if len(reply) != 4 or reply[:3] != ['WORK', 'RECEIVED', fields[1]] or reply[3] not in ('SKIP', 'BUILD', 'REVIEW'):
        raise ValueError('unconfirmed delivery')
    return reply[3]


def main(fields):
    from serial import Serial
    from serial.tools.list_ports import comports
    registered = identity()
    device, = [p.device for p in comports() if (p.vid,p.pid,p.serial_number)==(0x303a,0x1001,registered)]
    check = subprocess.run(['/usr/sbin/lsof', '-t', device, device.replace('/cu.', '/tty.')],
                           capture_output=True, timeout=5)
    if check.returncode != 1 or check.stdout or check.stderr:
        return 'held'
    with Serial(None,115200,timeout=.35,write_timeout=1,exclusive=True) as port:
        port.dtr = port.rts = False
        port.port = device
        port.open()
        time.sleep(1.6)
        return deliver(port, fields)


if __name__ == '__main__':
    print(main(sys.argv[1:]))
