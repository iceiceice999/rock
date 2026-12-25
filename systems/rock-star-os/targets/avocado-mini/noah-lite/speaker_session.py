"""Eve's local voice comparison mode, using the existing Cardputer microphone protocol."""
import argparse
import fcntl
from datetime import datetime
import os
from pathlib import Path
import shlex
import time
import unicodedata
import zlib

from PIL import Image, ImageDraw, ImageFont
from serial import Serial, SerialException
from serial.tools.list_ports import comports

from eve_speaker import Encoder, Profile, Retry, ROOT
import eve_household as household
from display import raster


EVENTS = {
    "RECORD": "マイクから録音開始を受信",
    "SAMPLE": "見本の確認待ち",
    "ENROLLED": "見本を登録",
    "TEST": "照合の確認待ち",
    "RESULT": "照合を確定",
    "RETRY": "入力の品質不足",
    "RETAKE": "見本の再録音が必要",
    "EXPIRED": "確認の有効時間が終了",
    "CANCEL": "取り消し",
    "SHOWN": "本体の描画応答とCRCが一致",
    "DISPLAY": "本体の表示応答を確認できず",
    "REDRAW": "画像転送を最初から再試行",
    "USB unavailable": "USB接続が利用できない",
    "Eve 話者照合": "照合モードを開始",
    "FORGOT": "登録を削除",
    "MEMBER": "家族の声の登録を開始",
    "HOUSEHOLD": "家族の聞き分けの試験を開始",
    "WHO": "聞き分けを確定",
    "LEFT": "家族の登録を1人削除",
    "ADOPTED": "1人用の登録を家族へ引き継ぎ",
}
journal = None


def record_event(path, items):
    # Never copy arbitrary serial lines, scores, identifiers or speech into the journal.
    if items[0] not in EVENTS:
        return
    text = EVENTS[items[0]]
    if items[0] in ("SAMPLE", "ENROLLED", "RESULT", "WHO") and type(items[1]) is int:
        text += f"（{items[1]}回目）"
    timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
    fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "a", encoding="utf-8") as out:
        out.write(f"- {timestamp}　{text}\n")


def status(*items):
    # Only counters and decisions are printed. No recording, vector or transcript.
    print(time.strftime("%H:%M:%S"), *items, flush=True)
    if journal is not None:
        try:
            record_event(journal, items)
        except OSError:
            print("制作記録を保存できませんでした。", flush=True)


def card(lines):
    title, line1, line2, color = lines
    image = Image.new("RGB", (512, 320), "#fffdf3")
    d = ImageDraw.Draw(image)
    d.rectangle((0, 0, 512, 73), fill=color)
    def label(y, text, size, ink="#10262a"):
        face = unicodedata.normalize("NFD", "ヒラギノ角ゴシック W6.ttc")
        font = ImageFont.truetype(str(Path("/System/Library/Fonts") / face), size)
        if d.textlength(text, font=font) > 480:
            raise ValueError("label too wide")
        d.text((17, y), text, font=font, fill=ink, anchor="lm")
    label(46, "Eve   /   声の照合", 29, "white")
    label(109, title, 38, color)
    label(165, line1, 29)
    label(210, line2, 28)
    d.line((17, 242, 493, 242), fill="#acbdb6", width=2)
    label(273, "Enterで戻る → 5秒長押し", 28)
    path = ROOT / "screen.png"
    image.save(path, format="PNG")
    return path


GREEN = "#105c50"
BLUE = "#195587"
AMBER = "#8b470f"
HINTS = {"short": "もう少し長く話して", "quiet": "静かな場所で近くから",
         "clipped": "少し離れて話して", "invalid": "もう一度話して",
         "inconsistent": "同じ人の声で再録音", "duplicate": "別の文で再録音",
         "taken": "登録済みの人と声が近い"}


class Trial:
    def __init__(self, profile, encoder):
        self.profile = profile
        self.encoder = encoder
        self.samples = 0
        self.pending = None

    def wants_home(self):
        return self.profile.owner is None

    def reset(self):
        self.pending = None
        self.profile.pending.clear()

    def home(self):
        if self.profile.owner is None:
            return ("本人の声を登録", "本人だけが3回話す", "毎回、自然な声で約5秒", BLUE)
        return ("登録済み", "声の照合を試せます", "自然な声で約5秒", GREEN)

    def ask(self, pcm):
        self.pending = None
        try:
            if self.profile.owner is None:
                vector = self.encoder(pcm)
            else:
                result = self.encoder.verify(self.profile.owner, pcm)
        except Retry as error:
            reason = str(error)
            self.pending = ("retry", reason)
            status("RETRY", reason)
            return "録音をやり直します"
        if self.profile.owner is None:
            self.pending = ("enroll", vector)
            status("SAMPLE",len(self.profile.pending)+1,"awaiting Enter")
            return f"本人の見本 {len(self.profile.pending)+1}/3 登録"
        # No probe embedding retained after comparison. Nothing is learned from tests.
        self.pending = ("check", result)
        status("TEST awaiting Enter")
        return "今回の声を照合する"

    def confirm(self):
        kind, data = self.pending
        self.pending = None
        try:
            if kind == "retry":
                raise Retry(data)
            if kind == "enroll":
                n = self.profile.enroll(data)
                status("ENROLLED", n)
                if n == 3:
                    return ("声の登録完了", "次は本人の声でテスト", "登録時と違う文を約5秒", GREEN)
                return (f"見本を登録  {n} / 3", "次も本人が話して", "別の文を約5秒", BLUE)
            if kind != "check":
                raise RuntimeError("unexpected confirmation")
            self.samples += 1
            verdict, score = data
            status("RESULT", self.samples, verdict, f"{score:.3f}")
            title, color = {"match":("登録者に近い", GREEN),
                            "different":("別の声に近い", BLUE),
                            "uncertain":("判定を保留", AMBER)}[verdict]
            hint = "静かな所で再度、約5秒" if verdict == "uncertain" else "録音を保存しません"
            return (title, f"照合 {self.samples}    類似度 {score:.2f}", hint, color)
        except Retry as exc:
            status("RETAKE", str(exc))
            return ("録り直してください", HINTS[str(exc)], "登録内容は変わりません", AMBER)


def nick(name, size):
    # 見出しは横480pxに収める。長い呼び名は画面の上だけ短くする。
    return name if len(name) <= size else name[:size-1] + "…"


class HouseholdTrial:
    """家族の登録（enrolling に呼び名）と、誰の声に近いかの試験（enrolling なし）。

    試験の声からは何も学ばない。登録済みの見本は、確定の操作でも変わらない。
    """

    def __init__(self, members, encoder, enrolling=None):
        self.members = members
        self.encoder = encoder
        self.enrollment = enrolling
        self.samples = 0
        self.pending = None

    def wants_home(self):
        return True

    def reset(self):
        self.pending = None
        if self.enrollment is not None:
            self.enrollment.pending.clear()

    def home(self):
        if self.enrollment is not None:
            return (f"{nick(self.enrollment.name, 6)}さんを登録", "本人だけが3回話す", "毎回、別の文を約5秒", BLUE)
        return (f"家族 {len(self.members.members)}人を登録済み", "誰の声に近いか試せます", "自然な声で約5秒", GREEN)

    def ask(self, pcm):
        self.pending = None
        try:
            if self.enrollment is not None:
                vector = self.encoder(pcm)
                self.pending = ("enroll", vector)
                status("SAMPLE", len(self.enrollment.pending)+1, "awaiting Enter")
                return f"{self.enrollment.name}さんの見本 {len(self.enrollment.pending)+1}/3 登録"
            evidence, parts = household.listen(self.encoder, pcm)
            if evidence == "none":
                raise Retry("short")
            decision = household.identify(self.members, evidence, parts, present=self.members.presence())
        except Retry as error:
            self.pending = ("retry", str(error))
            status("RETRY", str(error))
            return "録音をやり直します"
        # 比べた時の特徴や類似度は残さない。判定だけを持つ。
        self.pending = ("check", decision)
        status("TEST awaiting Enter")
        return "誰の声か照合する"

    def confirm(self):
        kind, data = self.pending
        self.pending = None
        try:
            if kind == "retry":
                raise Retry(data)
            if kind == "enroll":
                n = self.enrollment.add(data)
                status("ENROLLED", n)
                if n == 3:
                    name = self.enrollment.name
                    self.enrollment = None
                    return (f"{nick(name, 6)}さんを登録", "次は誰の声か試せます", "登録時と違う文を約5秒", GREEN)
                return (f"見本を登録  {n} / 3", "次も同じ人が話して", "別の文を約5秒", BLUE)
            if kind != "check":
                raise RuntimeError("unexpected confirmation")
            self.samples += 1
            decision = data
            status("WHO", self.samples, decision.kind, decision.reason)
            if decision.kind == "person":
                return (f"{nick(self.members.name(decision.member), 7)}さんの声", f"照合 {self.samples}", "録音を保存しません", GREEN)
            if decision.kind == "ask":
                return (f"{nick(self.members.name(decision.member), 8)}さん？", f"照合 {self.samples}  聞き返し", "Eveでは名前の確認を出します", AMBER)
            return ("登録外の声", f"照合 {self.samples}", "Eveではゲストとして扱います", BLUE)
        except Retry as exc:
            status("RETAKE", str(exc))
            return ("録り直してください", HINTS[str(exc)], "登録内容は変わりません", AMBER)


def interact(port, trial):
    # As with Eve, only a fresh physical Enter in CHECK can commit a sample.
    pcm = None
    asked = False
    last_ping = 0
    ready = False
    mode = None
    last_report = 0
    fragment = b""
    deadline = 0
    while True:
        now = time.monotonic()
        if now - last_ping >= 1:
            port.write(b"EVE PING\n")
            last_ping = now
        if asked and now >= deadline:
            trial.pending = None
            asked = False
            status("EXPIRED")
        fragment += port.read_until(b"\n", 192 - len(fragment))
        if not fragment.endswith(b"\n"):
            if len(fragment) >= 192:
                raise SerialException("Invalid line")
            continue
        line, fragment = fragment.strip(), b""
        if not line:
            continue
        if line.startswith(b"EVE READY "):
            fields = line.split()
            if len(fields)!=7 or fields[3:5] != [b"240", b"135"]:
                raise SerialException("Unsupported display")
            if mode != fields[5] or now - last_report >= 30:
                last_report = now
                mode = fields[5]
                status("READY", int(mode), "MIC", int(fields[6]))
            if not ready:
                ready = True
                if fields[5] == b"0" and trial.wants_home():
                    display(port, trial.home())
            if fields[5] == b"0" and asked:
                asked = False
                trial.pending = None
        elif line == b"EVE START" and ready:
            pcm = bytearray()
            trial.pending = None
            asked = False
            status("RECORD")
        elif line == b"EVE PCM":
            block = port.read(1600)
            if len(block) != 1600:
                raise SerialException("Incomplete sample")
            if pcm is not None:
                if len(pcm) + 1600 > 320000:
                    pcm = bytearray()
                    raise SerialException("Recording limit")
                pcm.extend(block)
            del block
        elif line == b"EVE END" and pcm is not None:
            try:
                prompt = trial.ask(pcm)
            finally:
                pcm[:] = bytes(len(pcm))
                pcm = None
            port.write(("EVE ASK "+prompt+"\n").encode())
            deadline = time.monotonic()+60
            asked = True
        elif line == b"EVE CANCEL":
            pcm = None
            trial.pending = None
            asked = False
            status("CANCEL")
        elif line == b"EVE BUILD" and asked and time.monotonic()<deadline:
            asked = False
            result = trial.confirm()
            display(port,result)


def display(port, lines):
    # Accumulate split USB replies. Never resubmit an enrollment on transfer failure.
    data = raster(card(lines))
    crc = f"{zlib.crc32(data):08x}".encode()
    last = time.monotonic()
    def exchange(command, expected):
        nonlocal last
        if time.monotonic() - last > 1:
            port.write(b"EVE PING\n")
            last = time.monotonic()
        port.write(b"EVE " + command + b"\n")
        # Flush the command before waiting for its acknowledgement.
        if hasattr(port, "flush"):
            port.flush()
        deadline = time.monotonic() + 1.7
        line = b""
        while time.monotonic() < deadline and len(line) < 192:
            line += port.read_until(b"\n", 192-len(line))
            if not line.endswith(b"\n"):
                continue
            line = line.strip()
            if line == b"EVE " + expected:
                return
            if line in (b"EVE BAD", b"EVE BUSY"):
                break
            line = b""
        raise ValueError("no confirmation for " + expected.decode())

    for attempt in range(2):
        try:
            exchange(b"FRAME", b"RX 0")
            for i in range(0, len(data), 80):
                exchange(b"PIX " + data[i:i+80].hex().encode(), f"RX {i+80}".encode())
                if i % 1280 == 0:
                    time.sleep(.002)
            exchange(b"SHOW " + crc, b"SHOWN " + crc)
            status("SHOWN", len(data), crc.decode())
            return
        except ValueError as exc:
            status("DISPLAY", str(exc)[:55])
            # A missing PIX acknowledgement is ambiguous. Never append the
            # same pixels twice. FRAME clears the device's partial buffer.
            if attempt or not str(exc).startswith("no confirmation for RX "):
                return
            status("REDRAW")


def selected_serial():
    path = Path.home() / "Documents/Eve-Cardputer/Start-Eve.command"
    command = next(s for s in path.read_text().splitlines() if s.startswith("exec "))
    args = shlex.split(command)
    return args[args.index("--serial")+1]


def main():
    global journal
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--forget", action="store_true")
    # 家族の聞き分け（docs/services/eve-who-spoke.md）。どれも Mac の中だけで完結する。
    parser.add_argument("--member", metavar="呼び名", help="家族の1人を、本体で3回話して登録する")
    parser.add_argument("--alias", action="append", default=[], metavar="別名", help="名乗りで使う別の呼び方（4つまで）")
    parser.add_argument("--household", action="store_true", help="登録した家族の誰の声に近いかを試す")
    parser.add_argument("--members", action="store_true", help="登録した家族と保存先の名前を表示する")
    parser.add_argument("--forget-member", metavar="呼び名", help="家族の1人の登録を消す")
    parser.add_argument("--adopt-owner", metavar="呼び名", help="1人用で登録済みの見本を、録り直さずに家族へ引き継ぐ")
    args = parser.parse_args()
    ROOT.mkdir(mode=0o700, exist_ok=True, parents=True)
    with (ROOT/"mode.lock").open("a+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("声の照合モードを先に終了してください。")
        profile = Profile()
        journal = ROOT / "steps.md"
        if args.forget:
            if profile.path.exists() and input("登録した声の特徴を消すには DELETE と入力してください > ")=="DELETE":
                profile.path.unlink()
                (ROOT/"screen.png").unlink(missing_ok=True)
                status("FORGOT")
                print("登録を削除しました。")
            return
        if args.members or args.forget_member or args.adopt_owner or args.member or args.household:
            members = household.Household()
            if args.members:
                for m in members.members.values():
                    print(m.name, "／別名", "・".join(m.aliases) or "なし", "／保存先 People/" + m.id)
                if not members.members:
                    print("家族はまだ登録されていません。")
                return
            if args.forget_member:
                member = members.find(args.forget_member)
                if member and input(f"{member.name}さんの声の特徴を消すには DELETE と入力してください > ") == "DELETE":
                    members.forget(member.id)
                    status("LEFT")
                    print("登録を削除しました。Eve の保存先 People/" + member.id + " は残しています。")
                elif member is None:
                    print("その呼び名は登録されていません。")
                return
            if args.adopt_owner:
                if profile.owner is None:
                    raise SystemExit("1人用の登録がありません。--member で登録してください。")
                try:
                    member = members.adopt(args.adopt_owner, profile.owner, args.alias)
                except Retry:
                    raise SystemExit("登録済みの家族と声が近いため、引き継げません。")
                status("ADOPTED")
                print(f"{member.name}さんとして引き継ぎました。1人用の登録はそのまま残しています。")
                return
            if args.member:
                trial = HouseholdTrial(members, Encoder(), members.begin(args.member, args.alias))
                status("MEMBER")
            else:
                if not members.members:
                    raise SystemExit("家族はまだ登録されていません。--member で登録してください。")
                trial = HouseholdTrial(members, Encoder())
                status("HOUSEHOLD")
        else:
            trial = Trial(profile,Encoder())
            status("Eve 話者照合", "登録あり" if profile.owner is not None else "未登録")
        serial = selected_serial()
        print("Enterを5秒長押し、約5秒話す、Enterで録音停止。Enterで確定、Delで取消。終了はControl+C。",flush=True)
        while True:
            device=next((p.device for p in comports() if (p.vid,p.pid)==(0x303a,0x1001)
                         and p.serial_number==serial), None)
            if device:
                try:
                    time.sleep(1.5)
                    with Serial(None,115200,timeout=.35,write_timeout=1,exclusive=True) as port:
                        port.dtr = port.rts = False
                        port.port = device
                        port.open()
                        interact(port,trial)
                except (OSError,SerialException):
                    status("USB unavailable")
                finally:
                    trial.reset()
            time.sleep(1)


if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("照合を終了しました。")
