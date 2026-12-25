import sys
import tempfile
import zlib
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from display import send_image


class Panel:
    def __init__(self, corrupt):
        self.data = bytearray()
        self.corrupt = corrupt

    def write(self, command):
        parts = command.split()
        if parts[1] == b"FRAME":
            self.reply = b"EVE RX 0"
        elif parts[1] == b"PIX":
            self.data.extend(bytes.fromhex(parts[2].decode()))
            self.reply = f"EVE RX {len(self.data)}".encode()
        else:
            assert len(self.data) == 64800 and self.data[:2] == b"\x00\xf8"
            assert self.data[-2:] == b"\x1f\x00"
            if self.corrupt:
                self.data[0] ^= 1
            checksum = f"{zlib.crc32(self.data):08x}".encode()
            self.reply = b"EVE SHOWN " + checksum if checksum == parts[2] else b"EVE BAD"

    def read_until(self, *args):
        return self.reply + b"\n"


with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "test.png"
    image = Image.new("RGB", (512,320), "red")
    image.paste("blue", (256,0,512,320))
    image.save(path)
    send_image(Panel(False), path)
    try:
        send_image(Panel(True), path)
    except ValueError:
        pass
    else:
        raise AssertionError("corrupted transfer reported success")
