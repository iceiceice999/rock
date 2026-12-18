"""Local Cardputer Eve bridge. Only physical confirmation generates a new draft."""
import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import uuid
import sys
from display import send_image
from focus import build_focus
import approvals
import resident
from speech import outcome, speak
import wave

from serial import Serial, SerialException
from serial.tools.list_ports import comports

ROOT = Path.home() / "Documents" / "Eve-Cardputer"
MODEL = ROOT / "ggml-base.bin"


def transcribe(pcm):
    if not 16000 <= len(pcm) <= 320000:
        raise ValueError("Audio duration")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "voice.wav"
        with wave.open(str(path), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", ""))
            wav.writeframes(pcm)
        subprocess.run(["whisper-cli", "-m", str(MODEL), "-l", "ja", "-nt", "-otxt",
                        "-f", str(path)], capture_output=True, timeout=55, check=True)
        text = " ".join(Path(str(path)+".txt").read_text().split())
        if not text or len(text) > 48 or not text.isprintable():
            raise ValueError("Repeat with a short request")
        return text


def generate(request, previous, folder):
    focus = build_focus(request, previous, folder)
    if focus:
        return focus
    result = subprocess.run(["node", "--experimental-strip-types", str(Path(__file__).with_name("eve-code.mjs"))],
                            input=json.dumps(dict(request=request, previous=previous)),
                            text=True, capture_output=True, timeout=155, check=True)
    data = json.loads(result.stdout)
    kind, content = data["task"], data["content"]
    print("Eve selected", kind, data["model"], flush=True)
    extension = {"image":".png", "code":".html", "translate":".txt", "answer":".txt"}[kind]
    name = time.strftime("Eve-%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6] + extension
    if kind == "image":
        print("Rendering locally with SD 1.5", flush=True)
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            image = Path(tmp) / name
            subprocess.run([sys.executable, str(Path(__file__).with_name("render.py")), str(image)],
                           input=content, text=True, capture_output=True, check=True, timeout=150)
            from display import raster
            raster(image)
            os.link(image, folder / name)
        print("Saved", name, flush=True)
        return folder / name, outcome(kind, request, content)
    with (folder / name).open("x") as out:
        out.write(content)
        out.flush()
        os.fsync(out.fileno())
    print("Saved", name, flush=True)
    return (content if kind == "code" else previous), outcome(kind, request, content)


def session(port, pool, server=None, assistant=None, household=None):
    """household があれば、話した人を見分けて、その人の保存先と直前の成果を使う。

    見分けは記憶の振り分けだけに使う。確定は今までどおり本体の Enter が要る。
    """
    expires = 0
    pcm = pending = task = None
    previous = ""
    who = None
    last_ping = ready = last_pull = 0
    busy = False
    while True:
        now = time.monotonic()
        if now - last_ping > 1:
            port.write(b"EVE PING\n")
            last_ping = now
        if server and not task and pcm is None and not pending and not busy:
            approvals.poll(server, port, now-ready < 4)
        if task and task.done():
            try:
                if pending and household:
                    result, spoken = task.result()
                    slot = household.spaces.key(who)
                    if isinstance(result, Path):
                        if result.name == "preview.png":
                            household.spaces.previous[slot] = ""
                        send_image(port, result)
                    else:
                        household.spaces.previous[slot] = result
                        port.write(b"EVE SAVED\n")
                    household.spaces.remember(slot, pending)
                    pending = who = None
                    try:
                        speak(port, spoken)
                    except (OSError, ValueError, subprocess.SubprocessError):
                        print("Speech unavailable, result retained", flush=True)
                elif pending:
                    result, spoken = task.result()
                    if isinstance(result, Path):
                        if result.name == "preview.png":
                            previous = ""
                        send_image(port, result)
                    else:
                        previous = result
                        port.write(b"EVE SAVED\n")
                    pending = None
                    try:
                        speak(port, spoken)
                    except (OSError, ValueError, subprocess.SubprocessError):
                        print("Speech unavailable, result retained", flush=True)
                elif household:
                    pending, who = task.result()
                    if assistant:
                        pending = assistant.confirm(pending)
                        expires = time.monotonic() + 60
                    port.write(("EVE ASK "+household.line(who, pending)+"\n").encode())
                else:
                    pending = task.result()
                    if assistant:
                        pending = assistant.confirm(pending)
                        expires = time.monotonic() + 60
                    port.write(("EVE ASK "+pending+"\n").encode())
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                print("Eve failed:", type(exc).__name__, flush=True)
                if assistant and type(exc) is ValueError:
                    print(str(exc), flush=True)
                if isinstance(exc, subprocess.CalledProcessError) and exc.stderr:
                    print(str(exc.stderr)[-350:], flush=True)
                pending = who = None
                port.write(b"EVE FAIL\n")
            task = None
        line = port.read_until(b"\n", 192).strip()
        if line.startswith(b"EVE READY "):
            if not ready:
                print(line.decode("ascii", "replace"), flush=True)
            ready = now
            busy = line.split()[5:6] not in ([b"0"], [b"8"], [b"5"])
            if line.split()[5:6] == [b"0"] and not task:
                pending = who = None
            if (line.split()[5:6] == [b"0"] and not task and pcm is None
                    and not pending and now-last_pull > 5):
                last_pull = now
                port.write(b"LOCAL PULL\n")
        elif line.startswith((b"RESULT ", b"TEAM ")):
            try:
                collect = resident.collect_team if line.startswith(b"TEAM ") else resident.collect
                ack = collect(ROOT, line)
            except (OSError, ValueError) as error:
                print("Noah local receipt retained:", type(error).__name__, flush=True)
            else:
                port.write(ack)
        elif line == b"EVE START" and now-ready < 4 and not task:
            pcm, pending = bytearray(), None
            print("Recording", flush=True)
        elif line == b"EVE PCM":
            block = port.read(1600)
            if len(block) != 1600:
                raise SerialException("Incomplete PCM")
            if pcm is not None and len(pcm) < 320000:
                pcm.extend(block)
        elif line == b"EVE CANCEL" and (not assistant or not task):
            pcm = pending = who = None
        elif line == b"EVE END" and pcm is not None and not task:
            print("Captured", len(pcm)//2, "samples", flush=True)
            if household:
                task = pool.submit(household.hear, bytes(pcm), transcribe)
            else:
                task = pool.submit(transcribe, bytes(pcm))
            pcm = None
        elif line == b"EVE BUILD" and pending and not task:
            print("EVE BUILD confirmed", flush=True)
            if assistant and (time.monotonic() >= expires or time.monotonic()-ready >= 4):
                pending = who = None
                port.write(b"EVE FAIL\n")
                continue
            if household:
                # 「ノエルさん？」の聞き返しは、本人が Enter で確かめた時だけ、その人として受ける。
                slot = household.spaces.key(who)
                task = pool.submit(assistant.generate if assistant else generate, pending,
                                   household.spaces.previous.get(slot, ""), household.spaces.folder(slot))
                continue
            task = pool.submit(assistant.generate if assistant else generate, pending, previous, ROOT)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serial", required=True)
    parser.add_argument("--assistants", action="store_true")
    parser.add_argument("--household", action="store_true",
                        help="登録した家族の誰が話したかを見分け、その人の保存先と直前の成果を使う")
    args = parser.parse_args()
    assistant = None
    household = None
    if args.household:
        # 声の照合と同じ部品（install_speaker.sh が入れる場所）を使う。
        speaker = Path.home() / "Library/Application Support/NoahCardputer/EveSpeaker"
        sys.path.insert(0, str(speaker / "deps"))
        import eve_household
        from eve_speaker import Encoder
        members = eve_household.Household()
        if not members.members:
            raise SystemExit("家族の声が未登録です。Start-Eve-Voice.command --member 呼び名 で登録してください。")
        household = eve_household.Listener(members, Encoder(), ROOT)
        print("聞き分けあり。登録した家族:", len(members.members), "人。"
              "名前の後に「？」が出たら、その人で合っている時だけEnter。違う時はDelで消し、"
              "「名前です、依頼」と言い直してください。", flush=True)
    if args.assistants:
        import assistants as assistant
        print("Enterを5秒長押し。「コーデックス、質問」または「クロード、質問」。"
              "Enterで録音終了。送信先と質問を確認しEnterで外部送信、Delで取消。利用枠を消費します。", flush=True)
    os.umask(0o077)
    if not MODEL.is_file():
        raise SystemExit("Missing Whisper model")
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        while True:
            device = next((p.device for p in comports() if (p.vid,p.pid)==(0x303a,0x1001)
                           and p.serial_number == args.serial), None)
            if device:
                # Allow a final on-device checkpoint before macOS opens DTR.
                time.sleep(1.5)
                try:
                    with Serial(None, 115200, timeout=.35, write_timeout=1, exclusive=True) as port:
                        port.dtr = port.rts = False
                        port.port = device
                        port.open()
                        if assistant:
                            session(port, pool, assistant=assistant, household=household)
                        else:
                            with approvals.listen() as server:
                                session(port, pool, server, household=household)
                except (OSError, SerialException) as exc:
                    if assistant:
                        print("USB接続待ち。ほかのEveを終了してください。", type(exc).__name__, flush=True)
            time.sleep(1)


if __name__ == "__main__":
    main()
