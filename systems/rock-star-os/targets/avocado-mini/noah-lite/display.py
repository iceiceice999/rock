"""Ship a checked, little-endian RGB565 raster over the existing USB line protocol."""
import time
import zlib
from PIL import Image, ImageOps, ImageStat


def raster(path):
    with Image.open(path) as src:
        if src.format != "PNG" or src.size != (512, 320):
            raise ValueError("Bad PNG")
        im = ImageOps.fit(src.convert("RGB"), (240, 135), method=Image.Resampling.LANCZOS)
    if max(ImageStat.Stat(im).stddev) < 3:
        raise ValueError("Blank image")
    return b"".join((((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)).to_bytes(2, "little")
                    for r, g, b in im.getdata())


def send_image(port, path):
    data = raster(path)
    crc = f"{zlib.crc32(data):08x}".encode()

    def exchange(cmd, want):
        port.write(b"EVE " + cmd + b"\n")
        end = time.monotonic() + 2
        while time.monotonic() < end:
            line = port.read_until(b"\n", 192).strip()
            if line == b"EVE " + want:
                return
            if line == b"EVE BAD":
                break
        raise ValueError("Display did not confirm " + want.decode())

    exchange(b"FRAME", b"RX 0")
    for i in range(0, len(data), 80):
        exchange(b"PIX " + data[i:i+80].hex().encode(), f"RX {i+80}".encode())
    exchange(b"SHOW " + crc, b"SHOWN " + crc)
    print("SHOWN", path.name, len(data), crc.decode(), flush=True)
