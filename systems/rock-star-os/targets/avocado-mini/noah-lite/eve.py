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
import last_result
import watch as steps
from speech import outcome, speak
import wave

from serial import Serial, SerialException
from serial.tools.list_ports import comports

ROOT = Path.home() / "Documents" / "Eve-Cardputer"
MODEL = ROOT / "ggml-base.bin"


class TooLong(last_result.Refused):
    def __init__(self):
        super().__init__("短く話し直してください。")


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
        if len(text) > 48:
            raise TooLong()
        if not text or not text.isprintable():
            raise ValueError("Repeat with a short request")
        return text


HISTORY_LOST = "依頼の履歴は残せませんでした。"


def tell(port, text):
    try:
        speak(port, text)
    except (OSError, ValueError, subprocess.SubprocessError):
        print("Speech unavailable, result retained", flush=True)


def recorded(household, slot, request):
    """The result is already saved. A history that cannot be written is reported, not raised."""
    try:
        household.spaces.remember(slot, request)
        return True
    except OSError as error:
        print("Request history not kept:", type(error).__name__, flush=True)
        return False


class Created(str):
    """The device message for a saved agent, told apart by type and not by its words."""


def created(name):
    # Already saved in Noah: a character the screen cannot show is replaced, not reported as a failure.
    name = "".join(c if c.isprintable() else " " for c in name)
    # The device keeps 159 bytes of a message. A longer name is cut between characters.
    return Created(("つくった: " + name).encode()[:150].decode(errors="ignore"))


def generate(request, previous, folder, api_port=None, utterance=None, watch=None, keep=True):
    previous = last_result.resume(request, previous, folder if keep else None)
    step = last_result.follow(request, previous, api_port, utterance, watch)
    if step["task"] == "agent":
        made = dict(kind="agent", id=step["id"], edits=step["edits"], request=request)
        said = created(step["name"])
        last_result.remember(folder if keep else None, made)
        return made, said
    # A guest never edits the timer of an earlier guest.
    focus = build_focus(request, previous or not keep, folder)
    if focus:
        return focus
    data = last_result.refusal(steps.run(
        ["node", "--experimental-strip-types", str(Path(__file__).with_name("eve-code.mjs"))],
        dict(request=request, previous=last_result.html(previous, step["edits"]), apiPort=api_port, utterance=utterance),
        watch))
    kind, content = data["task"], data["content"]
    print("Eve selected", kind, data["model"], flush=True)
    if kind == "agent":
        made = dict(kind="agent", id=utterance, edits=0, request=request)
        said = created(content)
        last_result.remember(folder if keep else None, made)
        return made, said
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
    if kind == "code":
        previous = dict(kind="code", id=name, edits=step["edits"], request=request, content=content)
        last_result.remember(folder if keep else None, previous)
        if data.get("left"):
            # Kept, but not finished: the remaining condition and the reason are shown and spoken.
            return dict(previous, left=data["left"]), data["left"]
    return previous, outcome(kind, request, content)


def session(port, pool, server=None, assistant=None, api_port=None, household=None):
    """household があれば、話した人を見分けて、その人の保存先と直前の成果を使う。

    見分けは記憶の振り分けだけに使う。確定は今までどおり本体の Enter が要る。
    """
    if household:
        # Like previous: after a reconnect, an earlier result is continued only when asked for.
        household.spaces.previous.clear()
    expires = 0
    pcm = pending = task = watch = None
    previous = ""
    last_ping = ready = last_pull = next_trust = 0
    utterance = who = None
    shown_trust = set()
    busy = False
    while True:
        now = time.monotonic()
        if now - last_ping > 1:
            port.write(b"EVE PING\n")
            last_ping = now
        if server and not task and pcm is None and not pending and not busy:
            approvals.poll(server, port, now-ready < 4)
            if api_port and now-ready < 4 and now >= next_trust:
                wait = approvals.poll_trust(port, api_port, shown_trust, server=server)
                next_trust = time.monotonic() + wait
        if watch and task:
            text = watch.latest()
            if text:
                port.write(("EVE TRY "+text+"\n").encode())
        if task and task.done():
            try:
                if pending:
                    result, spoken = task.result()
                    slot = household.spaces.key(who) if household else None
                    lost = bool(household) and not recorded(household, slot, pending)
                    if isinstance(result, Path):
                        if result.name == "preview.png":
                            previous = ""
                            if household:
                                household.spaces.keep(slot, "")
                        send_image(port, result)
                    else:
                        left = None
                        if isinstance(result, dict):
                            # Said once, about this result. The next answer must not show it again.
                            left = result.get("left")
                            result = {key: value for key, value in result.items() if key != "left"}
                        if household:
                            household.spaces.keep(slot, result)
                        else:
                            previous = result
                        shown = spoken if isinstance(spoken, Created) else left
                        if lost and not shown:
                            shown = "Mac に保存しました。" + HISTORY_LOST
                        port.write(("EVE SAVED "+shown+"\n").encode() if shown else b"EVE SAVED\n")
                    pending = who = None
                    tell(port, "エージェントを作りました。" if isinstance(spoken, Created) else spoken)
                    if lost:
                        tell(port, HISTORY_LOST)
                else:
                    request, who = task.result() if household else (task.result(), None)
                    if assistant:
                        request = assistant.confirm(request)
                        expires = time.monotonic() + 60
                    prompt = household.line(who, request) if household else request
                    # The device has a 160-byte buffer including the final NUL.
                    if not prompt or len(prompt.encode()) >= 160:
                        raise TooLong()
                    port.write(("EVE ASK "+prompt+"\n").encode())
                    pending = request
                    utterance = str(uuid.uuid4())
            except steps.Stopped:
                print("Stopped by the owner", flush=True)
                pending = who = None
                # Only this says "stopped" on the screen. Older firmware reads the second line.
                port.write(b"EVE STOPPED\n")
                port.write(b"EVE FAIL\n")
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                print("Eve failed:", type(exc).__name__, flush=True)
                if assistant and type(exc) is ValueError:
                    print(str(exc), flush=True)
                if isinstance(exc, subprocess.CalledProcessError) and exc.stderr:
                    print(str(exc.stderr)[-350:], flush=True)
                pending = who = None
                if isinstance(exc, TooLong):
                    port.write(b"EVE SHORT\n")  # Older firmware falls back to FAIL.
                port.write(b"EVE FAIL\n")
                if isinstance(exc, last_result.Refused):
                    print(str(exc), flush=True)
                    try:
                        speak(port, str(exc))
                    except (OSError, ValueError, subprocess.SubprocessError):
                        print("Speech unavailable", flush=True)
            task = watch = None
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
        elif line == b"EVE STOP" and watch:
            watch.stop.set()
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
            slot = household.spaces.key(who) if household else None
            last, folder = (household.spaces.last(slot), household.spaces.folder(slot)) if household else (previous, ROOT)
            # 「ノエルさん？」の聞き返しは、本人が Enter で確かめた時だけ、その人として受ける。
            if assistant:
                task = pool.submit(assistant.generate, pending, last, folder)
            else:
                watch = steps.Watch()
                # ゲストの成果の番号は残さない。次のゲストが「続きから」で開けないようにする。
                extra = (False,) if slot == "guest" else ()
                task = pool.submit(generate, pending, last, folder, api_port, utterance, watch, *extra)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serial", required=True)
    parser.add_argument("--assistants", action="store_true")
    parser.add_argument("--api-port", type=int, choices=range(1, 65536), metavar="PORT")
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
                                session(port, pool, server, api_port=args.api_port, household=household)
                except (OSError, SerialException) as exc:
                    if assistant:
                        print("USB接続待ち。ほかのEveを終了してください。", type(exc).__name__, flush=True)
            time.sleep(1)


if __name__ == "__main__":
    main()
