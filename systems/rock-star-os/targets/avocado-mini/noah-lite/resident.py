"""Durably collect the resident Noah agent's numbered, non-overlapping windows."""
from pathlib import Path
import json
import os
import re
import tempfile


def collect(folder, line):
    fields = line.decode('ascii').split()
    if len(fields) != 10 or fields[0] != 'RESULT' or not re.fullmatch('[0-9a-f]{8}', fields[1]):
        raise ValueError("Invalid agent report")
    key = fields[1]
    if not all(re.fullmatch('[0-9]{1,13}', x) for x in fields[2:]):
        raise ValueError("Invalid agent counter")
    seq, n, away, total, low, high, last, errors = map(int, fields[2:])
    if not (int(key, 16) and 1 <= seq <= 0xffffffff and 0 <= away <= n <= 0xffffffff
            and n and low <= last <= high <= 255 and low*n <= total <= high*n
            and errors <= 0xffffffff):
        raise ValueError("Inconsistent agent report")
    data = dict(agent_id=key, receipt=seq, sensor='esp32s3_chip_raw', count=n,
                usb_inactive_samples=away, sum=total, minimum=low, maximum=high,
                mean=round(total/n, 3), last=last, errors=errors)
    body = (json.dumps(data, indent=2) + '\n').encode()
    directory = Path(folder) / 'Noah-Local' / key
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    dest = directory / f'{seq:010d}.json'
    with tempfile.NamedTemporaryFile(dir=directory) as tmp:
        tmp.write(body)
        tmp.flush()
        os.fsync(tmp.fileno())
        try:
            os.link(tmp.name, dest)
        except FileExistsError:
            pass
    if dest.is_symlink() or dest.read_bytes() != body:
        raise ValueError("Receipt conflict")
    fd = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    print('NOAH LOCAL', key, seq, 'samples', n, 'USB inactive', away, flush=True)
    return f'LOCAL ACK {key} {seq}\n'.encode()
