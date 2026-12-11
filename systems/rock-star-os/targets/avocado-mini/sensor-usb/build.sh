#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${XTENSA_CC:=xtensa-esp32s3-elf-gcc}"
: "${ESPTOOL_PY:=python3}"
"$XTENSA_CC" -Os -Wall -Wextra -Werror -ffreestanding -fno-stack-protector \
    -fno-unwind-tables -mabi=call0 -mtext-section-literals -nostdlib \
    -Wl,-T,iram.ld -o sensor.elf sensor.c
"$ESPTOOL_PY" -m esptool --chip esp32s3 elf2image -o sensor.bin sensor.elf
"$ESPTOOL_PY" -m esptool --chip esp32s3 image_info sensor.bin
