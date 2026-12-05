#!/usr/bin/env bash
set -eu

: "${ANDROID_HOME:?Set ANDROID_HOME to an SDK with Android 35 and build-tools 35.0.0}"
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17 or newer}"
out="${1:?Pass an absolute APK output path}"
here="$(cd -- "$(dirname -- "$0")" && pwd)"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex" "$tmp/resources"

manifest="$here/AndroidManifest.xml"
sources=("$here"/src/si/avoado/noah/autofill/*.java)
link_args=(-o "$tmp/base.apk" -I "$platform")
case "${2:-}" in
  --fixture)
    manifest="$here/test/AndroidManifest.xml"
    sources=("$here"/test/src/si/avoado/noah/autofill/test/*.java)
    ;;
  "")
    "$tools/aapt2" compile --dir "$here/res" -o "$tmp/resources/resources.zip"
    link_args+=("$tmp/resources/resources.zip")
    ;;
  *) echo "Unknown build target" >&2; exit 2 ;;
esac
"$tools/aapt2" link --manifest "$manifest" "${link_args[@]}"
"$JAVA_HOME/bin/javac" --release 8 -cp "$platform" -d "$tmp/classes" "${sources[@]}"
"$JAVA_HOME/bin/jar" cf "$tmp/classes.jar" -C "$tmp/classes" .
"$tools/d8" --release --min-api 30 --lib "$platform" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex" && zip -q -0 "$tmp/base.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$tmp/base.apk" "$out"
