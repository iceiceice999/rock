"""Export only the fixed review inputs from an explicitly selected local build."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import zipfile

LIMIT = 16 << 20


def check(condition):
    if not condition:
        raise ValueError('build input refused')


def parts(kind, source):
    if kind == 'rootfs':
        from ext4 import Volume, File
        inode = Volume(source, offset=0).inode_at('/usr/sbin/rockd')
        check(isinstance(inode, File))
        yield 'rockd', inode.open().read(LIMIT + 1)
    elif kind == 'standalone':
        yield 'rockd', source.read(LIMIT + 1)
    else:
        with zipfile.ZipFile(source) as archive:
            entries = [e for e in archive.infolist() if e.filename.endswith('.dex')]
            check(1 <= len(entries) <= 8)
            names = ['classes.dex'] + [f'classes{i}.dex' for i in range(2, len(entries)+1)]
            check(sorted(e.filename for e in entries) == names)
            check('AndroidManifest.xml' in archive.namelist())
            check(sum(e.file_size for e in entries) <= LIMIT)
            for name in names:
                with archive.open(name) as entry:
                    yield name, entry.read(LIMIT + 1)


def export(kind, path, expected, dest):
    check(re.fullmatch('[0-9a-f]{64}', expected))
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as source:
        info = os.fstat(fd)
        check(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1)
        check(0 < info.st_size <= (2 << 30 if kind == 'rootfs' else 128 << 20))
        check(hashlib.file_digest(source, 'sha256').hexdigest() == expected)
        source.seek(0)
        files = list(parts(kind, source))
        check(all(0 < len(data) <= LIMIT for _, data in files))
        after = os.fstat(fd)
        check((info.st_mtime_ns, info.st_ctime_ns) == (after.st_mtime_ns, after.st_ctime_ns))
    dest.mkdir(mode=0o700)
    manifest = dict(schema='rock-zword-input/1', kind=kind, source=expected, files=[])
    for name, data in files:
        with (dest / name).open('xb') as out:
            out.write(data)
        manifest['files'].append(hashlib.sha256(data).hexdigest())
    payload = json.dumps(manifest, sort_keys=True).encode()
    with (dest / 'build.json').open('xb') as out:
        out.write(payload)
    return hashlib.sha256(payload).hexdigest()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=('rootfs', 'standalone', 'apk'))
    parser.add_argument('input', type=Path)
    parser.add_argument('sha256')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    try:
        print(export(args.kind, args.input, args.sha256, args.output))
    except ImportError:
        parser.exit(2, 'rootfs の読取りには ext4 1.4.1 が必要です。\n')
    except Exception:
        parser.exit(2, '対象、所有者、容量、ハッシュ、出力先を確認してください。\n')
