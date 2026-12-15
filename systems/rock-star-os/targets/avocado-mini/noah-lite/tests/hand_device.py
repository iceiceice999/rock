"""Observe only firmware state. Perform W enrollment and both gestures by hand."""
import argparse
import time

import serial
from serial.tools.list_ports import comports

parser = argparse.ArgumentParser()
parser.add_argument("--serial", required=True)
args = parser.parse_args()
device, = [p.device for p in comports() if (p.vid, p.pid, p.serial_number)
           == (0x303a, 0x1001, args.serial)]
with serial.Serial(None, 115200, timeout=.3, write_timeout=1, exclusive=True) as port:
    port.dtr = port.rts = False
    port.port = device
    port.open()
    time.sleep(3)
    port.reset_input_buffer()
    print("Press W once, say タイマー after the tone. Wait for W Eve READY.")
    print("Wave and say タイマー after the tone. Wait for READY and repeat.")
    previous = None
    paused = False
    start = time.monotonic()
    while time.monotonic() - start < 240:
        port.write(b"HAND STATE\n")
        words = port.readline(256).split()
        if len(words) == 14 and words[0] == b"HAND" and all(v.isdigit() for v in words[1:]):
            values = tuple(map(int, words[1:]))
            stage, trained, wakes, matches, stops, resumes = values[:6]
            if values[:6] != previous:
                print("stage trained wakes matches stops resumes", *values[:6],
                      "distance", values[9], "paused", values[10], flush=True)
                previous = values[:6]
            if not trained:
                paused = False
            if stage == 4 and trained and stops and values[10]:
                paused = True
            if (stage == 4 and trained and paused and resumes and not values[10]
                    and wakes >= matches >= 2 and matches == stops + resumes):
                print("Firmware reported pause and resume. Confirm gesture timing with the operator.")
                break
        time.sleep(.2)
    else:
        raise SystemExit("No complete pause/resume pair observed")
