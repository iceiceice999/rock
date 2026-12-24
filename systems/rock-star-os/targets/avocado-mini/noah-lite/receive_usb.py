"""Optional USB display after an offline trial. No Wi-Fi or session credentials."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time
from serial import Serial
from serial.tools.list_ports import comports
from PIL import Image, ImageDraw, ImageFont
from inbox import exchange
from display import send_image


class DisplayPort:
    def __init__(self, port):
        self.port = port

    def write(self, message):
        self.port.write(message)
        self.port.flush()
        time.sleep(.08 if message == b"EVE FRAME\n" else .006)

    def read_until(self, *args):
        return self.port.read_until(*args)


def verify(data, run):
    if str(data.get("run")) != run or data.get("version") != 1:
        raise ValueError("Wrong run")
    key = data.get("jobId", "")
    pool = data["pool"]
    if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", key):
        raise ValueError("Invalid job")
    if pool["requestId"] != key or pool["mode"] != "isolated" or pool["text"] != "item,qty\r\napple,3\r\npear,4\r\n":
        raise ValueError("Unexpected sample")
    if data["total"] != 7 or not re.fullmatch("[0-9a-f]{64}", data["resultSha256"]):
        raise ValueError("Unexpected cloud result")
    return key


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serial", required=True)
    parser.add_argument("run")
    args = parser.parse_args()
    if not re.fullmatch("[0-9]{8,16}", args.run):
        raise ValueError("Invalid run")
    repo = "iceiceice999/rock"
    def api(route):
        return json.loads(subprocess.check_output(["gh","api",f"repos/{repo}/actions/runs/{args.run}"+route], timeout=25))
    meta = api("")
    if (meta["head_branch"],meta["path"],meta["conclusion"],meta["event"]) != ("main",".github/workflows/mii-offline.yml","success","workflow_dispatch"):
        raise ValueError("Not a completed mii trial")
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["gh","run","download",args.run,"--repo",repo,"--name","mii-public-receipt","--dir",folder],check=True,timeout=50)
        receipt = json.loads((Path(folder)/"mii-result.json").read_text())
        key = verify(receipt,args.run)
        name = f"MII1-{key}-{receipt['total']}"
        if not any(j["name"]==name and j["conclusion"]=="success" for j in api("/jobs")["jobs"]):
            raise ValueError("Receipt mismatch")
        frame = Image.new("RGB",(512,320),"#f6f6ea")
        draw = ImageDraw.Draw(frame)
        for y,size,text in [(14,31,"Noah    /    Cloud + USB"),(84,52,"Inventory:  "+str(receipt["total"])),(170,31,"Apple  3     Pear  4"),(235,28,"Job  "+key[:8])]:
            draw.text((25,y),text,font=ImageFont.truetype("/System/Library/Fonts/Hiragino Sans GB.ttc",size),fill="#153e38")
        path=Path(folder)/"result.png"
        frame.save(path)
        device,=[p.device for p in comports() if (p.vid,p.pid,p.serial_number)==(0x303a,0x1001,args.serial)]
        with Serial(None,115200,timeout=.4,write_timeout=1,exclusive=True) as port:
            port.dtr=port.rts=False
            port.port=device
            port.open()
            state=exchange(port,b'MII STATE').split()
            if state[:2]!=['MII','STATE'] or state[3]!=args.run:
                raise ValueError("Device has a different pending run")
            send_image(DisplayPort(port),path)
            print("USB display confirmed",args.run,key)


if __name__ == "__main__":
    main()
