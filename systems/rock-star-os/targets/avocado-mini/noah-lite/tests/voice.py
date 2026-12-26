"""A fake serial peer exercises the same Eve session without using a microphone."""
from concurrent.futures import Future
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import eve


spoken = []
eve.speak = lambda port, text: spoken.append(text)


class Pool:
    def __init__(self):
        self.calls = []

    def submit(self, fn, *args):
        self.calls.append((fn, args))
        result = Future()
        result.set_result("カウンター" if fn == eve.transcribe else ("<html></html>", "完了"))
        return result


class Peer:
    def __init__(self, commands):
        self.commands = iter(commands)
        self.sent = []

    def write(self, data):
        self.sent.append(data)

    def read(self, n):
        return bytes(n)

    def read_until(self, *args):
        return next(self.commands)


def exercise(last):
    peer = Peer([b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END", last, b"EVE BUILD"])
    pool = Pool()
    try:
        eve.session(peer, pool)
    except StopIteration:
        pass
    assert "EVE ASK カウンター\n".encode() in peer.sent
    assert len(pool.calls[0][1][0]) == 19200
    if last == b"EVE CANCEL":
        assert len(pool.calls) == 1
    else:
        assert len(pool.calls) == 2 and pool.calls[1][0] == eve.generate
        assert b"EVE SAVED\n" in peer.sent


exercise(b"EVE CANCEL")
exercise(b"EVE BUILD")

assert spoken == ["完了"]

# On reconnect a lost acknowledgement must not create a second result file.
import tempfile
with tempfile.TemporaryDirectory() as directory:
    eve.ROOT = Path(directory)
    for _ in range(2):
        peer = Peer([b'EVE READY 24 240 135 0 1', b'RESULT a1234567 1 15 12 1200 75 85 79 0'])
        try:
            eve.session(peer, Pool())
        except StopIteration:
            pass
        assert b'LOCAL PULL\n' in peer.sent
        assert b'LOCAL ACK a1234567 1\n' in peer.sent
    assert len(list(eve.ROOT.rglob('*.json'))) == 1


# Editing the last result: every version stays, and only the number survives a reconnect.
import json
import subprocess
import last_result
import watch

calls = []


def fake_run(args, input=None, **options):
    data = json.loads(input)
    script = Path(args[-1]).name
    calls.append((script, data))
    if script == "focus-cli.mjs":
        reply = None
    elif script == "eve-code.mjs" and "係を作って" in data["request"]:
        assert data["apiPort"] == 8123
        reply = dict(task="agent", model="device", content="整える")
    elif script == "eve-code.mjs":
        assert isinstance(data["previous"], str)
        reply = dict(task="code", model="local", content=f"<html>{len(calls)}</html>")
    elif "作って" in data["request"]:
        reply = dict(task="none", edits=0)
    elif data["previous"]["kind"] == "agent":
        assert data["confirm"] is True and data["port"] == 8123
        reply = dict(task="agent", id=data["utterance"], name="整える（2版）", edits=data["previous"]["edits"] + 1)
    else:
        reply = dict(task="none", edits=data["previous"]["edits"] + 1)
    return subprocess.CompletedProcess(args, 0, json.dumps(reply), "")


real_run, real_step = subprocess.run, watch.run
subprocess.run = fake_run
try:
    with tempfile.TemporaryDirectory() as directory:
        folder = Path(directory)
        previous, _ = eve.generate("カウンターを作って", "", folder)
        first = previous["id"]
        for _ in range(10):
            previous, _ = eve.generate("色を変えて", previous, folder)
        assert previous["edits"] == 10 and len(list(folder.glob("*.html"))) == 11
        assert (folder / first).read_text() == "<html>1</html>"
        # The limit of ten is on the tries for one result. Each spoken edit is a new version with its own tries.
        previous, _ = eve.generate("色を変えて", previous, folder)
        assert previous["edits"] == 11 and len(list(folder.glob("*.html"))) == 12
        assert all(data["previous"] for script, data in calls[1:] if script == "eve-code.mjs")
        # Kept on the Mac: number, kind and count. Not the request or the content.
        assert json.loads((folder / last_result.STATE).read_text()) == dict(kind="code", id=previous["id"], edits=11)
        assert (folder / last_result.STATE).stat().st_mode & 0o077 == 0
        # After a reconnect nothing is continued until the owner asks for it.
        assert last_result.resume("色を変えて", "", folder) == ""
        assert last_result.resume("続きから直して", "", folder)["content"] == previous["content"]
        # A new page starts its own count, and the model does not see the earlier page.
        fresh, _ = eve.generate("別のカウンターを作って", previous, folder)
        assert fresh["edits"] == 0 and calls[-1][0] == "eve-code.mjs" and calls[-1][1]["previous"] == ""

        # The number could not be kept: the earlier number stays and no temporary file is left.
        def full_disk(*args):
            raise OSError("disk")

        kept, real_replace = (folder / last_result.STATE).read_text(), last_result.os.replace
        last_result.os.replace = full_disk
        try:
            last_result.remember(folder, dict(kind="code", id=previous["id"], edits=1))
        finally:
            last_result.os.replace = real_replace
        assert (folder / last_result.STATE).read_text() == kept and not list(folder.glob(".last-*"))

        agent = "12345678-1234-1234-1234-123456789abc"
        version = "22345678-1234-1234-1234-123456789abc"
        last_result.remember(folder, dict(kind="agent", id=agent, edits=0, request="secret"))
        made, said = eve.generate("続きから直して", "", folder, 8123, version)
        assert (made["kind"], made["id"], made["edits"]) == ("agent", version, 1) and said == "つくった: 整える（2版）"
        assert calls[-1][1]["previous"]["id"] == agent
        # Asked to continue with nothing to continue: refused, with nothing made or saved. None: no record at all.
        for broken in ("{", "[]", '{"kind":"code","id":"../x.html","edits":0}', '{"kind":"agent","id":"x","edits":0}',
                       '{"kind":"code","id":"Eve-20200101-000000-abcdef.html","edits":0}', None):
            if broken is None:
                (folder / last_result.STATE).unlink()
            else:
                (folder / last_result.STATE).write_text(broken)
            calls.clear()
            before = sorted(folder.iterdir())
            try:
                eve.generate("続きから直して", "", folder)
                raise SystemExit("A missing result was continued")
            except last_result.Refused as refusal:
                assert str(refusal) == "前の成果が見つかりません。"
            assert calls == [] and sorted(folder.iterdir()) == before
            assert last_result.resume("短く直して", "", folder) == ""

        # The earlier shape, a plain HTML string, still edits without asking continue.mjs.
        calls.clear()
        made, _ = eve.generate("色を変えて", "<html>old</html>", folder)
        assert [script for script, _ in calls] == ["eve-code.mjs"] and calls[0][1]["previous"] == "<html>old</html>"
        # A timer request sees a recorded result exactly as it saw the string: not a timer edit.
        for last in ("<html>old</html>", made):
            calls.clear()
            eve.generate("15分に変えて", last, folder)
            assert [data["allowEdit"] for script, data in calls if script == "focus-cli.mjs"] == [False]

        # Interrupted while editing: no new result, and the kept number is still the earlier one.
        kept = (folder / last_result.STATE).read_text()

        def broken_run(args, **options):
            raise subprocess.TimeoutExpired(args[0], 155)

        subprocess.run = broken_run
        try:
            eve.generate("色を変えて", made, folder)
            raise SystemExit("An interrupted edit was reported as made")
        except subprocess.TimeoutExpired:
            pass
        subprocess.run = fake_run
        assert (folder / last_result.STATE).read_text() == kept

        # Stopped at the limit: the last page stays as a version, and what is missing is said.
        def unfinished(args, input=None, **options):
            done = fake_run(args, input=input, **options)
            reply = json.loads(done.stdout)
            if reply and reply["task"] == "code":
                reply["left"] = "10回で止めました。残り1つ: 赤いボタン: 青いまま"
            done.stdout = json.dumps(dict(progress=dict(text="1/10"))) + "\n" + json.dumps(reply)
            return done

        subprocess.run = unfinished
        kept_page = (folder / made["id"]).read_text()
        part, said = eve.generate("色を変えて", made, folder)
        assert part["left"] == said and "残り1つ" in said and (folder / part["id"]).is_file()
        assert part["edits"] == made["edits"] + 1 and (folder / made["id"]).read_text() == kept_page

        # No usable page in any try: nothing is saved.
        def never(args, input=None, **options):
            done = fake_run(args, input=input, **options)
            if Path(args[-1]).name == "eve-code.mjs":
                done.stdout = json.dumps(dict(task="refused", message="10回で止めました。残り1つ: 形"))
            return done

        subprocess.run = never
        before = sorted(folder.iterdir())
        try:
            eve.generate("色を変えて", part, folder)
            raise SystemExit("A page that was never made was reported")
        except last_result.Refused as refusal:
            assert "残り1つ" in str(refusal)
        assert sorted(folder.iterdir()) == before
        subprocess.run = fake_run

    # Make an Agent, then edit it: the second request goes to continue.mjs and the number moves to the new version.
    class Running(Pool):
        words = iter(("文章を整える係を作って", "もっと短く直して"))

        def submit(self, fn, *args):
            result = super().submit(fn, *args)
            if fn == eve.transcribe:
                result = Future()
                result.set_result(next(self.words))
            elif fn == eve.generate:
                result = Future()
                result.set_result(fn(*args))
            return result

    # The session runs its steps with progress. Here the same steps answer from fake_run.
    watch.run = lambda args, data, watching: real_step(args, data)
    with tempfile.TemporaryDirectory() as directory:
        eve.ROOT = Path(directory)
        calls.clear()
        spoken.clear()
        turn = [b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END", b"", b"EVE BUILD"]
        peer, pool = Peer(turn * 2 + [b""]), Running()
        try:
            eve.session(peer, pool, api_port=8123)
        except StopIteration:
            pass
        first, second = [args[4] for fn, args in pool.calls if fn == eve.generate]
        assert first != second and [script for script, _ in calls] == ["eve-code.mjs", "continue.mjs"]
        assert calls[0][1]["utterance"] == first
        assert calls[1][1]["previous"] == dict(kind="agent", id=first, edits=0, request="文章を整える係を作って")
        # The screen names the Agent and its version. The voice does not read the name aloud.
        assert [line.decode() for line in peer.sent if line.startswith(b"EVE SAVED")] == [
            "EVE SAVED つくった: 整える\n", "EVE SAVED つくった: 整える（2版）\n"]
        assert spoken == ["エージェントを作りました。"] * 2
        # The longest saved name still fits the message of the device, cut between characters.
        long = eve.created("漢" * 80 + "（2版）")
        assert long.startswith("つくった: 漢") and len(long.encode()) < 160 and len(("EVE SAVED " + long).encode()) < 190
        # The number is the only thing written: no request text and no draft file.
        assert [path.name for path in eve.ROOT.iterdir()] == [last_result.STATE]
        assert json.loads((eve.ROOT / last_result.STATE).read_text()) == dict(kind="agent", id=second, edits=1)

    # The unfinished part belongs to the page it was said about. A later answer, which keeps that page
    # as the last result, neither shows it again nor loses the page.
    left = "10回で止めました。残り1つ: 赤いボタン: 青いまま"

    def answering(args, input=None, **options):
        done = fake_run(args, input=input, **options)
        if Path(args[-1]).name == "eve-code.mjs":
            words = json.loads(input)["request"]
            done.stdout = json.dumps(dict(task="answer", model="local", content="晴れです。") if words == "天気は？"
                                     else dict(task="code", model="local", content="<html>red</html>", left=left))
        return done

    subprocess.run = answering
    with tempfile.TemporaryDirectory() as directory:
        eve.ROOT = Path(directory)
        calls.clear()
        spoken.clear()
        peer, pool = Peer(turn * 3 + [b""]), Running()
        pool.words = iter(("赤いボタンを作って", "天気は？", "色を変えて"))
        try:
            eve.session(peer, pool)
        except StopIteration:
            pass
        assert [line.decode() for line in peer.sent if line.startswith(b"EVE SAVED")] == [
            f"EVE SAVED {left}\n", "EVE SAVED\n", f"EVE SAVED {left}\n"]
        assert spoken == [left, "晴れです。", left]
        edited = [data for script, data in calls if script == "eve-code.mjs"][-1]
        assert edited["previous"] == "<html>red</html>"
finally:
    subprocess.run = real_run
    watch.run = real_step


# A refusal says why, saves nothing and leaves the last result in place. Each utterance has its own number.
class Refusing(Pool):
    def submit(self, fn, *args):
        result = super().submit(fn, *args)
        if fn == eve.generate:
            result = Future()
            result.set_exception(last_result.Refused("上限です。"))
        return result


spoken.clear()
turn = [b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END", b"", b"EVE BUILD"]
peer, pool = Peer(turn * 2 + [b""]), Refusing()
try:
    eve.session(peer, pool, api_port=8123)
except StopIteration:
    pass
builds = [args for fn, args in pool.calls if fn == eve.generate]
assert len(builds) == 2 and builds[0][3] == 8123 and builds[0][4] != builds[1][4]
assert peer.sent.count(b"EVE FAIL\n") == 2 and b"EVE SAVED\n" not in peer.sent
assert spoken == ["上限です。"] * 2


# Progress reaches the device, the unfinished part is shown, and stop ends the step before a save.
import threading


class Working(Pool):
    """Generation stays open until the test has sent its lines."""
    result = None

    def submit(self, fn, *args):
        result = super().submit(fn, *args)
        if fn == eve.generate:
            args[5].lines.put("1/10 条件: 赤いボタン")
            args[5].lines.put("2/10 直し: 赤いボタン: 青いまま")
            self.watch, self.open = args[5], Future()
            return self.open
        return result


def working(lines, finish):
    pool = Working()

    class Later(Peer):
        def read_until(self, *args):
            line = next(self.commands)
            if line == b"FINISH":
                finish(pool)
                return b""
            return line

    peer = Later([b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END", b"", b"EVE BUILD", b"", *lines])
    try:
        eve.session(peer, pool)
    except StopIteration:
        pass
    return peer, pool


left = "10回で止めました。残り1つ: 赤いボタン: 青いまま"
spoken.clear()
peer, pool = working([b"FINISH", b""], lambda pool: pool.open.set_result((dict(kind="code", id="x", edits=0, left=left), left)))
assert "EVE TRY 2/10 直し: 赤いボタン: 青いまま\n".encode() in peer.sent
assert ("EVE SAVED " + left + "\n").encode() in peer.sent and not pool.watch.stop.is_set()
assert len(("EVE SAVED " + left).encode()) < 160 and spoken == [left]
peer, pool = working([b"EVE STOP", b"FINISH", b""], lambda pool: pool.open.set_exception(watch.Stopped()))
assert pool.watch.stop.is_set() and peer.sent.count(b"EVE FAIL\n") == 1 and b"EVE SAVED\n" not in peer.sent
assert b"EVE STOPPED\n" in peer.sent
# A stop after the save began, with no answer: never shown as stopped, and the owner is told to look in Noah.
spoken.clear()
unsure = "できたか確かめられませんでした。Noahで確かめてください。"
peer, pool = working([b"EVE STOP", b"FINISH", b""], lambda pool: pool.open.set_exception(last_result.Refused(unsure)))
assert b"EVE STOPPED\n" not in peer.sent and b"EVE FAIL\n" in peer.sent and spoken == [unsure]
assert eve.created("文章\u3000整理") == "つくった: 文章 整理"


def child(body, stop_after=None):
    seen = watch.Watch()
    if stop_after is not None:
        threading.Timer(stop_after, seen.stop.set).start()
    with tempfile.TemporaryDirectory() as directory:
        mark = Path(directory) / "mark"
        code = "import json,sys,time\nfrom pathlib import Path\nmark=Path(sys.argv[1])\nrequest=json.load(sys.stdin)\n" + body
        try:
            return watch.run([sys.executable, "-u", "-c", code, str(mark)], dict(request="赤く"), seen), seen, mark.exists()
        except (watch.Stopped, subprocess.SubprocessError) as error:
            return type(error), seen, mark.exists()


progress = "print(json.dumps(dict(progress=dict(text='1/10'))))\n"
got, seen, _ = child(progress + "print(json.dumps(dict(progress=dict(text='2/10'))))\nprint(json.dumps(dict(task='code',said=request['request'])),end='')")
assert got == dict(task="code", said="赤く") and seen.latest() == "2/10" and seen.latest() is None
assert child(progress + "time.sleep(20)\nmark.write_text('x')", .5)[::2] == (watch.Stopped, False)
saving = "print(json.dumps(dict(progress=dict(saving=True))))\n"
assert child(progress + saving + "time.sleep(1.5)\nmark.write_text('x')\nprint(json.dumps(dict(task='agent')))", .8)[::2] == (dict(task="agent"), True)
assert child("raise SystemExit(1)")[0] == subprocess.CalledProcessError
early = watch.Watch()
early.stop.set()
try:
    watch.run(["never-started"], {}, early)
    raise SystemExit("Started after stop")
except watch.Stopped:
    pass


# The same queue supplies the owner and revision. A timeout never submits a decision.
import os
import time
import approvals

os.environ["NOAH_LOCAL_COOKIE"] = "synthetic"
owner = "owner-v1:" + "b" * 64
row = {"id": "request-one", "revision": 4, "category": "money_out", "target": "sample.test",
       "amountMinor": 123, "currency": "JPY", "expiresAt": int(time.time() * 1000) + 5000}
decisions = []


def api(port, cookie, decision=None, scope=None):
    assert port == 8123 and cookie == "synthetic"
    if decision is None:
        return {"open": True, "ownerScope": owner, "waiting": [row]}
    decisions.append((decision, scope))


def ask(port, client, first, second, record, expires, trust):
    assert client is None and trust and expires > time.time()
    assert (first, second) == ("支払い 123円", "sample.test")
    return "ALLOW"


seen = set()
approvals.poll_trust(None, 8123, seen, api, lambda *args, **kwargs: "EXPIRE")
assert not decisions
approvals.poll_trust(None, 8123, seen, api, ask)
assert not decisions
approvals.poll_trust(None, 8123, set(), api, ask)
assert decisions == [({"action": "decide", "requestId": "request-one", "via": "device",
                      "revision": 4, "answer": "approve"}, owner)]

# A rejected or lost answer is not treated as delivered: the same request is asked again.
def refused(port, cookie, decision=None, scope=None):
    if decision is None:
        return {"open": True, "ownerScope": owner, "waiting": [row]}
    raise OSError("409")


for answer in ("ALLOW", "DENY"):
    seen = set()
    approvals.poll_trust(None, 8123, seen, refused, lambda *args, **kwargs: answer)
    assert not seen
approvals.poll_trust(None, 8123, seen, api, lambda *args, **kwargs: "LATE")
assert not seen and len(decisions) == 1

# A line the 222 px screen would cut is left for the Noah screen, and does not block the queue.
row["amountMinor"] = None
row["target"] = "a" * 27
assert approvals.trust_lines(row) == ("支払い", "a" * 27)
for target in ("한국", "a|b", "a" * 28, "漢" * 14, "sample\ttest", "sample\u202etest"):
    assert approvals.trust_lines({**row, "target": target}) is None
long = {**row, "id": "request-long", "target": "a" * 28}
short = {**row, "id": "request-short", "target": "sample.test"}
asked = []
approvals.poll_trust(None, 8123, set(),
                     lambda *args: {"open": True, "ownerScope": owner, "waiting": [long, short]},
                     lambda port, client, first, second, *rest, **kwargs: asked.append(second) or "EXPIRE")
assert asked == ["sample.test"]

# The local HTTP helper: a refused read is empty, a refused decision is an error, and the cookie stays in the header.
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

requests = []


class Refuse(BaseHTTPRequestHandler):
    def do_GET(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        requests.append((self.command, self.path, self.headers["Cookie"], self.headers["X-Rock-Owner-Scope"], body))
        self.send_response(409)
        self.end_headers()

    do_POST = do_GET

    def log_message(self, *args):
        pass


web = HTTPServer(("127.0.0.1", 0), Refuse)
threading.Thread(target=web.serve_forever, daemon=True).start()
assert approvals.trust_api(web.server_port, "synthetic") == {}
try:
    approvals.trust_api(web.server_port, "synthetic", {"action": "decide"}, owner)
    raise AssertionError("A refused decision must fail")
except OSError:
    pass
web.shutdown()
assert [r[:4] for r in requests] == [("GET", "/api/noah/trust", "synthetic", None),
                                     ("POST", "/api/noah/trust", "synthetic", owner)]
assert all(b"synthetic" not in r[4] for r in requests)

# The real prompt line must pass the firmware's receiver: one line, no control bytes, under its 224 byte buffer.
class Prompt:
    def __init__(self, answer):
        self.answer, self.sent, self.queue = answer, [], []

    def write(self, data):
        self.sent.append(data)
        if data.startswith(b"EVE ASKTRUST "):
            token = data.split()[2]
            self.queue = [b"REG READY " + token + b" 1\n", b"REG " + self.answer + b" " + token + b"\n"]

    def read_until(self, *args):
        return self.queue.pop(0) if self.queue else b""


future = time.time() + 600
for answer in (b"ALLOW", b"DENY", b"EXPIRE"):
    device = Prompt(answer)
    assert approvals.decide(device, None, "支払い 123円", "漢" * 13, lambda event: None, future, trust=True) == answer.decode()
    line = device.sent[0]
    assert line.endswith(b"\n") and len(line) < 224 and all(c >= 32 and c != 127 for c in line[:-1])
    head, field = line[:-1].decode().split("|")
    assert field == "漢" * 13 and head.split(" ", 3)[3] == "支払い 123円"
firmware = (Path(__file__).resolve().parents[1] / "src" / "panel.h").read_text()
assert "strchr(host, trust ? '|' : ' ')" in firmware

# An unanswered request leaves the screen free; a failed prompt is tried again later; a registration goes first.
waiting = {**short, "expiresAt": int(future * 1000)}
listing = lambda *args: {"open": True, "ownerScope": owner, "waiting": [waiting]}
for answer, wait, kept in (("EXPIRE", 60, True), ("USB_TIMEOUT", 60, False), ("TONE_ERROR", 60, False),
                           ("BUSY", 5, False), ("CANCEL", 5, False)):
    seen = set()
    assert approvals.poll_trust(None, 8123, seen, listing, lambda *args, **kwargs: answer) == wait
    assert bool(seen) == kept
import socket
left, right = socket.socketpair()
with left, right:
    right.send(b"x")
    assert approvals.poll_trust(Prompt(b"ALLOW"), 8123, set(), listing, server=left) == 5

# Only a created agent is announced as one, whatever the words of an ordinary answer are.
for result, expected, voice in ((eve.Created("つくった: 整える係"), "EVE SAVED つくった: 整える係\n", "エージェントを作りました。"),
                                ("つくった: a\nEVE FAIL", "EVE SAVED\n", "つくった: a\nEVE FAIL")):
    class Maker(Pool):
        def submit(self, fn, *args):
            future_result = super().submit(fn, *args)
            if fn == eve.generate:
                future_result = Future()
                future_result.set_result(("", result))
            return future_result

    peer = Peer([b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END",
                 b"EVE READY 24 240 135 3 1", b"EVE BUILD", b"EVE READY 24 240 135 4 1"])
    try:
        eve.session(peer, Maker())
    except StopIteration:
        pass
    assert expected.encode() in peer.sent and spoken[-1] == voice
    assert b"EVE FAIL" not in b"".join(peer.sent)
