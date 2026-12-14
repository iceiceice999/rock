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
    save_receipt(folder, key, seq, data)
    print('NOAH LOCAL', key, seq, 'samples', n, 'USB inactive', away, flush=True)
    return f'LOCAL ACK {key} {seq}\n'.encode()


def collect_team(folder, line):
    fields = line.decode('ascii').split()
    if (len(fields) != 14 or fields[0] != 'TEAM' or not re.fullmatch('[0-9a-f]{8}', fields[1])
            or not all(re.fullmatch('[0-9]{1,10}', x) and int(x)<=0xffffffff for x in fields[2:])):
        raise ValueError('Invalid team report')
    key = fields[1]
    seq, active, ticks, offline, left, rounds, resting, run, checked, away, primes, largest = map(int, fields[2:])
    if (not seq or not int(key, 16) or max(active, resting, run)>1 or offline>ticks
            or away>checked or primes>checked or largest>checked+1 or left>1500000):
        raise ValueError('Inconsistent team report')
    data = dict(receipt=seq, focus=dict(agent_id=key+'-T', running=bool(active),
        ticks=ticks, usb_inactive_ticks=offline, remaining_ms=left, rounds=rounds,
        resting=bool(resting)), compute=dict(agent_id=key+'-C', running=bool(run),
        checked=checked, usb_inactive_checked=away, primes=primes, largest_prime=largest))
    save_receipt(folder, key, seq, data, 'team')
    print('NOAH TEAM', key, seq, ticks, checked, flush=True)
    return f'LOCAL RECEIVED {key} {seq}\n'.encode()


def save_receipt(folder, key, seq, data, subdir=''):
    body = (json.dumps(data, indent=2) + '\n').encode()
    directory = Path(folder) / 'Noah-Local' / key / subdir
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
