"""One Chrome native messaging connection per user-initiated conversion."""
import base64
import json
import os
from pathlib import Path
import re
import signal
import struct
import subprocess
import sys
import tempfile

ORIGIN = "chrome-extension://bclflikkgppciapemfeeopngekflhbga/"
HOST = "si.avoado.youtube_mp3"
MAX_BYTES = 512 * 1024 * 1024


class Failure(Exception):
    pass


def receive():
    header = sys.stdin.buffer.read(4)
    if not header:
        raise EOFError
    size, = struct.unpack("=I", header)
    if not 0 < size <= 256 * 1024:
        raise Failure("input")
    message = json.loads(sys.stdin.buffer.read(size))
    if not isinstance(message, dict):
        raise Failure("input")
    return message


def send(**message):
    data = json.dumps(message).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def public_audio(video_id, folder):
    import yt_dlp

    def check(info, *, incomplete):
        if not incomplete and (info.get("id") != video_id or info.get("is_live")
                               or info.get("has_drm") or info.get("availability") not in
                               (None, "public", "unlisted")):
            return "Unavailable"

    def progress(info):
        if info.get("downloaded_bytes", 0) > MAX_BYTES:
            raise Failure("limit")

    options = {
        "format": "bestaudio/best", "outtmpl": str(folder / "source.%(ext)s"),
        "quiet": True, "no_warnings": True, "noprogress": True,
        "noplaylist": True, "cachedir": False, "socket_timeout": 15, "retries": 1,
        "extractor_retries": 1, "fragment_retries": 1, "skip_unavailable_fragments": False,
        "js_runtimes": {"node": {}, "deno": {}},
        "max_filesize": MAX_BYTES, "match_filter": check, "progress_hooks": [progress],
    }
    try:
        with yt_dlp.YoutubeDL(options) as client:
            info = client.extract_info("https://www.youtube.com/watch?v=" + video_id)
    except yt_dlp.utils.DownloadError:
        raise Failure("unavailable") from None
    files = [p for p in folder.glob("source.*") if p.suffix in (".webm", ".m4a", ".mp4", ".opus")]
    if not info or len(files) != 1 or info.get("id") != video_id:
        raise Failure("unavailable")
    return files[0], info.get("title") or video_id


def recording(folder):
    source = folder / "capture.webm"
    send(ready=True)
    with source.open("xb") as output:
        while True:
            part = receive()
            if part == {"finish": True}:
                break
            if set(part) != {"audio"} or not isinstance(part["audio"], str):
                raise Failure("input")
            output.write(base64.b64decode(part["audio"], validate=True))
            if output.tell() > MAX_BYTES:
                raise Failure("limit")
    if not source.stat().st_size:
        raise Failure("audio")
    return source


def convert(source, title, rate, destination):
    # The input comes from this job's private directory. Never accept a path from Chrome.
    stem = re.sub(r'[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]', "_", title)
    stem = stem.encode()[:180].decode(errors="ignore").strip(" .") or "YouTube"
    out = source.parent / "result.mp3"
    args = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
            "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,ogg",
            "-i", str(source), "-map", "0:a:0", "-map_metadata", "-1",
            "-metadata", "title=" + stem, "-af", "asetpts=N/SR/TB", "-c:a", "libmp3lame", "-b:a", f"{rate}k", str(out)]
    if subprocess.run(args, stdin=subprocess.DEVNULL, timeout=1800).returncode or out.stat().st_size < 1024:
        raise Failure("audio")
    # Atomic publication without replacing a previous download, even across tabs.
    for n in range(1, 1001):
        target = destination / (stem + (f" ({n})" if n > 1 else "") + ".mp3")
        try:
            os.link(out, target)
            return target.name
        except FileExistsError:
            continue
    raise Failure("disk")


def run(request, destination):
    mode, video_id, rate = (request.get(key) for key in ("mode", "id", "rate"))
    title = request.get("title", "")
    if (mode not in ("full", "record") or type(rate) is not int or rate not in (128, 320)
            or not isinstance(video_id, str) or not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII)
            or not isinstance(title, str) or len(title) > 256):
        raise Failure("input")
    destination.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination, prefix=".mp3-") as tmp:
        if mode == "full":
            source, title = public_audio(video_id, Path(tmp))
        else:
            source = recording(Path(tmp))
        send(converting=True)
        send(saved=convert(source, title or video_id, rate, destination))


if __name__ == "__main__":
    if sys.argv[1:] != [ORIGIN]:
        sys.exit(1)
    # Chrome terminates the host when a tab is closed or a job is cancelled.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    os.umask(0o077)
    try:
        run(receive(), Path.home() / "Downloads")
    except EOFError:
        pass
    except Failure as error:
        send(error=str(error))
    except (ValueError, struct.error):
        send(error="input")
    except (ImportError, FileNotFoundError):
        send(error="setup")
    except subprocess.TimeoutExpired:
        send(error="audio")
    except OSError:
        send(error="disk")
