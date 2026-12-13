"""Register this local, unpacked Chrome extension only, for the current macOS user."""
from pathlib import Path
from approvals import DIR
import hashlib
import json
import os
import shlex
import sys

os.umask(0o077)
bundle = Path(sys.argv[1]).resolve(strict=True)
assert (bundle / 'manifest.json').is_file()
identifier = hashlib.sha256(os.fsencode(bundle)).hexdigest()[:32].translate(
    str.maketrans("0123456789abcdef", "abcdefghijklmnop"))
name = "si.avoado.noah.cardputer"
DIR.mkdir(parents=True,exist_ok=True,mode=0o700)
path = DIR / "noah-approval"
host = Path(__file__).resolve().with_name("native_approval.py")
content = "#!/bin/sh\nexec " + shlex.join([sys.executable, "-E", "-s", str(host)]) + "\n"
manifest = {"name":name, "path":str(path), "type":"stdio", "description":"Noah Cardputer input approval",
            "allowed_origins":[f"chrome-extension://{identifier}/"]}
target = Path.home()/"Library/Application Support/Google/Chrome/NativeMessagingHosts"/(name+".json")
target.parent.mkdir(parents=True,exist_ok=True)
for file, data in [(path, content), (target,json.dumps(manifest,indent=2))]:
    if file.exists():
        if file.is_symlink() or file.read_text() != data:
            raise RuntimeError(f"Existing host differs: {file}")
    else:
        with file.open("x") as f:
            f.write(data)
path.chmod(0o700)
print(identifier)
