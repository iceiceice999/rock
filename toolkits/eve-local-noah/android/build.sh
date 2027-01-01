#!/bin/bash
# Local test APK. SDK tools + a JDK are needed only on the build machine.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_TOOLS:?Set ANDROID_TOOLS to the absolute path of build-tools/35.0.0}"
: "${ANDROID_JAR:?Set ANDROID_JAR to a platform android.jar (API 35)}"
: "${APK_OUT:?Set APK_OUT to the absolute destination APK path}"
: "${EVE_KEYSTORE:?Set EVE_KEYSTORE to a test keystore}"
: "${EVE_PASSFILE:?Set EVE_PASSFILE to its password file}"
: "${EVE_MODELS:?Set EVE_MODELS to a local GGUF directory}"
BUILD=$(mktemp -d)
trap 'rm -rf -- "$BUILD"' EXIT
mkdir "$BUILD/classes" "$BUILD/dex"
"$ANDROID_TOOLS/aapt2" compile --dir res -o "$BUILD/resources.zip"
"$ANDROID_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -o "$BUILD/stage.apk" "$BUILD/resources.zip"
javac -encoding UTF-8 --release 8 -classpath "$ANDROID_JAR" -d "$BUILD/classes" MainActivity.java
"$ANDROID_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$BUILD/dex" "$BUILD"/classes/si/avoado/eve/noah/local/*.class
node --input-type=module -e 'import {weights} from "../weights.mjs";console.log(JSON.stringify(weights))' > "$BUILD/weights.json"
python3 - "$BUILD" "$EVE_MODELS" <<'PY'
import json,sys,hashlib
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED,ZIP_STORED
build,models=map(Path,sys.argv[1:])
assets='app.js index.html ui.css engine.js verify.js check.html icon.svg manifest.webmanifest wllama.wasm wllama-compat.wasm LICENSE.txt'.split()
with ZipFile(build/'stage.apk','a',compression=ZIP_DEFLATED) as apk:
 apk.write(build/'dex/classes.dex','classes.dex')
 for name in assets:
  apk.write(Path('../dist')/name,'assets/'+name)
 files=[]
 for role,part in json.loads((build/'weights.json').read_text()).items():
  name=part['name'];p=models/name
  if role=='update' and not p.exists():continue
  with p.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
  if part['bytes']!=p.stat().st_size or digest!=part['sha']:raise ValueError(name+' is incomplete or unrecognized')
  apk.write(p,'assets/models/'+name,compress_type=ZIP_STORED);files.append(name)
 apk.writestr('assets/models/bundled.json',json.dumps(files))
 print('Packaged',files)
PY
"$ANDROID_TOOLS/zipalign" -f 4 "$BUILD/stage.apk" "$BUILD/aligned.apk"
"$ANDROID_TOOLS/apksigner" sign --ks "$EVE_KEYSTORE" --ks-pass "file:$EVE_PASSFILE" --out "$BUILD/app.apk" "$BUILD/aligned.apk"
"$ANDROID_TOOLS/apksigner" verify --verbose "$BUILD/app.apk"
"$ANDROID_TOOLS/zipalign" -c 4 "$BUILD/app.apk"
if "$ANDROID_TOOLS/aapt2" dump permissions "$BUILD/app.apk" | grep -q 'uses-permission'; then echo "Unexpected permissions" >&2;exit 1;fi
cp "$BUILD/app.apk" "$APK_OUT"
