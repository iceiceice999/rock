from pathlib import Path
import tempfile
import sys
import json
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from resident import collect

with tempfile.TemporaryDirectory() as folder:
    line = b'RESULT a1234567 1 15 12 1200 75 85 79 0'
    for _ in range(2):
        assert collect(folder, line) == b'LOCAL ACK a1234567 1\n'
    dest, = Path(folder).rglob('*.json')
    assert json.loads(dest.read_text())['mean'] == 80
    for bad in [line.replace(b'1200', b'1201'), line.replace(b' 12 ', b' 22 '),
                line.replace(b'a1234567', b'../../..'), line[:-2]]:
        try:
            collect(folder, bad)
        except ValueError:
            continue
        raise AssertionError('Invalid receipt acknowledged')
    assert json.loads(dest.read_text())['sum'] == 1200

from resident import collect_team
with tempfile.TemporaryDirectory() as folder:
    line = b'TEAM a1234567 1 1 30 28 1470000 0 0 1 960 896 162 953'
    for _ in range(2):
        assert collect_team(folder, line) == b'LOCAL RECEIVED a1234567 1\n'
    path, = Path(folder).rglob('*.json')
    assert json.loads(path.read_text())['compute']['largest_prime']==953
    for bad in (line.replace(b' 28 ', b' 31 '), line.replace(b' 896 ', b' 800 ')):
        try:
            collect_team(folder, bad)
        except ValueError:
            continue
        raise AssertionError('Invalid or conflicting team receipt')
