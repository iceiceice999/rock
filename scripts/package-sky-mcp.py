from pathlib import Path
from io import BytesIO
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
output = root / 'public/toolkits/sky-mcp-connector.zip'
sources = [
    root / 'toolkits/sky-mcp-connector',
    root / 'toolkits/spider-guard',
    root / 'toolkits/mr',
    root / 'toolkits/fashion-brand-ops',
    # Device-repair agents run as Sky Tool SDK local tools beside the connector.
    root / 'toolkits/noah-print-queue',
    # The letting-go agent (手放す物を見分ける) also runs as a local tool beside the connector.
    root / 'toolkits/noah-letting-go',
    root / 'toolkits/sky-tool-sdk',
]

# The pack has no lib/: a file that only passes on a shared list is packed as that list itself.
replaced = {
    root / 'toolkits/noah-letting-go/model-catalog.mjs': root / 'lib/noah-model-catalog.mjs',
}

buffer = BytesIO()
with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
    for source in sources:
        for path in sorted(source.rglob('*')):
            if not path.is_file() or '__pycache__' in path.parts or 'node_modules' in path.parts or path.suffix in {'.db', '.db-shm', '.db-wal'}:
                continue
            name = 'sky-mcp-pack/' + path.relative_to(source.parent).as_posix()
            info = zipfile.ZipInfo(name, date_time=(2026, 9, 12, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if path.suffix in {'.command', '.mjs'} and (path.name == 'server.mjs' or path.suffix == '.command') else 0o644) << 16
            archive.writestr(info, replaced.get(path, path).read_bytes())

payload = buffer.getvalue()
def entries(data):
    # 圧縮後のバイトは zlib の実装（Mac の zlib・Linux の zlib-ng など）で変わるので、
    # 名前・日時・属性・圧縮の種類・中身で比べる。
    with zipfile.ZipFile(BytesIO(data)) as archive:
        return [(i.filename, i.date_time, i.external_attr, i.compress_type, archive.read(i)) for i in archive.infolist()]

if '--check' in sys.argv:
    if not output.exists() or entries(output.read_bytes()) != entries(payload):
        raise SystemExit('Sky MCP Connector ZIPがsourceと一致しません。npm run mcp:packageを実行してください。')
    print(f'{output}: sourceと一致')
else:
    output.write_bytes(payload)
    print(output)
