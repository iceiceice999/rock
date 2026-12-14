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
