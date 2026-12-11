"""Read the ESP32-S3 internal temperature ADC over USB, using a RAM image."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic, sleep

from esptool.cmds import detect_chip, load_ram
from esptool.reset import HardReset
from serial import Serial


def capture(port):
    chip = detect_chip(port=port, connect_mode="usb_reset")
    if chip.CHIP_NAME != "ESP32-S3" or chip.IS_STUB:
        raise RuntimeError("ESP32-S3 ROM loader required")
    image = Path(__file__).with_name("sensor.bin")
    load_ram(chip, argparse.Namespace(filename=str(image)))
    port.dtr = False
    port.rts = False
    port.timeout = 2
    port.reset_input_buffer()
    samples = []
    for _ in range(8):
        if port.write(b"T") != 1:
            raise RuntimeError("USB request was not written")
        packet = port.read(4)
        if len(packet) != 4 or packet[:2] != b"MT" or packet[2] ^ packet[3] != 255:
            raise RuntimeError("Temperature sensor response missing or invalid: " + packet.hex())
        samples.append(packet[2])
        sleep(0.1)
    return {
        "schema": "rockstaros.mii-esp32s3-temperature/1",
        "observedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "samples": samples,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("output", type=Path, help="Create a new capture JSON file")
    args = parser.parse_args()
    port = Serial(baudrate=115200, timeout=0.25, write_timeout=2)
    port.port = args.port
    port.dtr = False
    port.rts = False
    port.open()
    try:
        sample = capture(port)
    finally:
        try:
            HardReset(port, uses_usb=True)()
            port.timeout = 0.25
            deadline = monotonic() + 6
            received = b""
            while monotonic() < deadline:
                received = (received + port.read(512))[-4096:]
                if any(marker in received for marker in (b"creating hal instance", b"keyboard init")):
                    print("Original firmware startup observed")
                    break
            else:
                print("Normal reset requested; original firmware log not observed")
        finally:
            port.close()
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(sample, file)
        file.write("\n")
    print(f"Received {len(sample['samples'])} internal temperature ADC samples: {sample['samples']}")


if __name__ == "__main__":
    main()
