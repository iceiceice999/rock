"""Eve の聞き分け（eve_household.py）。マイク・学習済みの重み・本体は使わない。声の特徴は合成の数。"""
from concurrent.futures import Future
import contextlib
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import eve_household as eh
import eve_speaker as es

E = np.eye(es.DIM, dtype=np.float32)


def probe(a, b=0.0):
    """登録者 A（E[0]）に a、B（E[1]）に b だけ近い、長さ 1 の特徴。"""
    rest = 1 - a * a - b * b
    assert rest >= 0
    return es.unit(a * E[0] + b * E[1] + np.sqrt(rest) * E[2])


def full(v):
    return "full", (v, v, v)


class Fake:
    """identify が見るのは members だけ。"""
    def __init__(self, *voices):
        self.members = {f"{i:016x}": eh.Member(f"{i:016x}", n, (), v) for i, (n, v) in enumerate(voices, 1)}

    def name(self, member_id):
        return self.members[member_id].name


A, B = f"{1:016x}", f"{2:016x}"


class IdentifyTest(unittest.TestCase):
    def setUp(self):
        self.two = Fake(("ノエル", E[0]), ("かいや", E[1]))

    def decide(self, evidence_parts, **kw):
        return eh.identify(self.two, *evidence_parts, **kw)

    def test_clear_voice_is_the_only_direct_person(self):
        d = self.decide(full(probe(.8, .1)))
        self.assertEqual((d.kind, d.member, d.reason), ("person", A, "voice"))
        self.assertFalse(hasattr(d, "score"))

    def test_short_voice_never_decides_alone(self):
        d = self.decide(("short", (probe(.9, .0),)))
        self.assertEqual((d.kind, d.member, d.reason), ("ask", A, "short"))

    def test_two_close_voices_ask(self):
        d = self.decide(full(probe(.6, .55)))
        self.assertEqual((d.kind, d.member, d.others, d.reason), ("ask", A, (B,), "close"))
        d = self.decide(full(probe(.55, .48)))
        self.assertEqual((d.kind, d.member, d.others, d.reason), ("ask", A, (B,), "close"))

    def test_presence_breaks_a_near_tie_but_never_overrides_a_clear_absent_voice(self):
        d = self.decide(full(probe(.55, .48)), present={A})
        self.assertEqual((d.kind, d.member, d.reason), ("person", A, "voice+presence"))
        d = self.decide(full(probe(.6, .55)), present={A})
        self.assertEqual((d.kind, d.reason), ("ask", "presence-conflict"))
        d = self.decide(full(probe(.8, .1)), present={B})
        self.assertEqual((d.kind, d.member, d.reason), ("ask", A, "presence-conflict"))
        d = self.decide(full(probe(.1, .05)), present=set())
        self.assertEqual(d.kind, "guest")

    def test_uncertain_asks_and_unknown_is_guest(self):
        d = self.decide(full(probe(.4, .1)))
        self.assertEqual((d.kind, d.member, d.reason), ("ask", A, "uncertain"))
        d = self.decide(full(probe(.1, .05)))
        self.assertEqual((d.kind, d.member, d.reason), ("guest", None, "unknown-voice"))

    def test_halves_that_disagree_do_not_become_a_person(self):
        whole = probe(.8, .1)
        d = eh.identify(self.two, "full", (whole, E[0], E[1]))
        self.assertNotEqual(d.kind, "person")

    def test_declaration_is_accepted_only_when_the_voice_does_not_contradict(self):
        d = self.decide(full(probe(.8, .1)), declared=A)
        self.assertEqual((d.kind, d.member, d.reason), ("person", A, "declared"))
        d = self.decide(full(probe(.1, .8)), declared=A)
        self.assertEqual((d.kind, d.member, d.reason), ("guest", None, "declared-mismatch"))
        d = self.decide(full(probe(.4, .7)), declared=A)
        self.assertEqual((d.kind, d.reason), ("guest", "declared-mismatch"))
        d = self.decide(full(probe(.45, .5)), declared=A)
        self.assertEqual((d.kind, d.member), ("person", A))
        d = self.decide(("none", ()), declared=B)
        self.assertEqual((d.kind, d.member, d.reason), ("ask", B, "declared-unheard"))
        with self.assertRaises(ValueError):
            self.decide(full(probe(.8)), declared="f" * 16)

    def test_no_usable_voice(self):
        self.assertEqual(self.decide(("none", ())).kind, "guest")
        d = self.decide(("none", ()), present={B})
        self.assertEqual((d.kind, d.member, d.reason), ("ask", B, "unheard"))
        one = Fake(("ノエル", E[0]))
        self.assertEqual(eh.identify(one, "none", ()).kind, "ask")
        self.assertEqual(eh.identify(Fake(), *full(probe(.9))).kind, "guest")


class RegistryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name) / "household"
        self.home = eh.Household(self.dir)

    def enroll(self, name, axis, aliases=()):
        e = self.home.begin(name, aliases)
        for k in (10, 11, 12):
            n = e.add(E[axis] + .3 * E[axis + k])
        self.assertEqual(n, 3)
        return self.home.find(name)

    def test_enroll_keeps_only_private_centroids_and_reloads(self):
        a = self.enroll("ノエル", 0, ["Noelle"])
        b = self.enroll("かいや", 1)
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), sorted(["members.json", f"{a.id}.bin", f"{b.id}.bin"]))
        for p in self.dir.iterdir():
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)
        again = eh.Household(self.dir)
        self.assertEqual([m.name for m in again.members.values()], ["ノエル", "かいや"])
        np.testing.assert_allclose(again.members[a.id].voice, a.voice, atol=1e-6)
        self.assertEqual(again.find("noelle").id, a.id)
        self.assertEqual(again.find("ノエル").id, again.find("のえる").id)

    def test_tampered_or_exposed_files_fail_closed(self):
        a = self.enroll("ノエル", 0)
        path = self.dir / f"{a.id}.bin"
        data = path.read_bytes()
        path.write_bytes(data[:-1] + bytes([data[-1] ^ 1]))
        self.assertRaises(ValueError, eh.Household, self.dir)
        path.write_bytes(data)
        swapped = self.dir / f"{'0' * 16}.bin"
        index = json.loads((self.dir / "members.json").read_text())
        index["members"][0]["id"] = "0" * 16
        swapped.write_bytes(data)
        os.chmod(swapped, 0o600)
        (self.dir / "members.json").write_text(json.dumps(index))
        self.assertRaises(ValueError, eh.Household, self.dir)
        index["members"][0]["id"] = a.id
        (self.dir / "members.json").write_text(json.dumps(index))
        eh.Household(self.dir)
        path.chmod(0o644)
        self.assertRaises(PermissionError, eh.Household, self.dir)
        path.chmod(0o600)
        self.dir.chmod(0o755)
        self.assertRaises(PermissionError, eh.Household, self.dir)
        self.dir.chmod(0o700)

    def test_a_voice_too_close_to_a_member_or_a_duplicate_name_is_refused(self):
        self.enroll("ノエル", 0)
        e = self.home.begin("そっくり")
        with self.assertRaisesRegex(es.Retry, "taken"):
            e.add(E[0] + .2 * E[30])
        for name in ["ノエル", "のえる", "NOELLE"]:
            if name == "NOELLE":
                self.home.forget("ノエル")
                self.enroll("ノエル", 0, ["noelle"])
            with self.assertRaises(ValueError):
                self.home.begin(name)
        for bad in ["", "ノエル ちゃん", "a|b", "長すぎる呼び名です九", "x/y"]:
            with self.assertRaises(ValueError):
                self.home.begin(bad)

    def test_member_limit_and_forget(self):
        for i in range(eh.MAX_MEMBERS):
            self.enroll(f"人{i}", 40 + i)
        with self.assertRaises(ValueError):
            self.home.begin("七人目")
        gone = self.home.forget("人0")
        self.assertFalse((self.dir / f"{gone.id}.bin").exists())
        self.assertIsNone(eh.Household(self.dir).find("人0"))
        self.assertEqual(len(eh.Household(self.dir).members), eh.MAX_MEMBERS - 1)

    def test_aliases_that_differ_only_in_letter_form_do_not_lock_the_registry(self):
        a = self.enroll("ノエル", 0, ["Noelle", "noelle", "ＮＯＥＬＬＥ", "のえる"])
        self.assertEqual(a.aliases, ("Noelle",))
        self.assertEqual(eh.Household(self.dir).find("NOELLE").id, a.id)

    def test_adopt_an_existing_single_owner_without_recording_again(self):
        owner = es.unit(E[5])
        m = self.home.adopt("ノエル", owner, ["noelle"])
        self.assertEqual(eh.Household(self.dir).find("noelle").id, m.id)
        with self.assertRaises(es.Retry):
            self.home.adopt("べつ", es.unit(E[5] + .1 * E[6]))

    def test_declaration(self):
        a = self.enroll("ノエル", 0, ["noelle"])
        b = self.enroll("かいや", 1)
        self.assertEqual(self.home.declared("ノエルです、タイマー作って"), (a.id, "タイマー作って"))
        self.assertEqual(self.home.declared("のえるだよ。15分に変更して"), (a.id, "15分に変更して"))
        self.assertEqual(self.home.declared("Noelle です, ダークモードにして"), (a.id, "ダークモードにして"))
        self.assertEqual(self.home.declared("かいやさんです 画像を作って"), (b.id, "画像を作って"))
        self.assertEqual(self.home.declared("かいやとして、メモして"), (b.id, "メモして"))
        # 人の話・呼びかけ・言い差しは名乗りにしない。
        for plain in ["ノエルタイマー作って", "ノートです、メモして", "ノエルです", "タイマー作って",
                      "ノエルは、どこにいる？", "ノエル、これ見て", "Noelle, ダークモードにして",
                      "ノエルから、メッセージ送って", "かいやが、作ったやつ見せて"]:
            self.assertEqual(self.home.declared(plain)[0], None, plain)

    def test_presence_only_from_a_fresh_private_well_formed_note(self):
        a = self.enroll("ノエル", 0)
        note = self.dir / "present.json"
        now = 1_800_000_000
        def put(value, mode=0o600):
            note.write_text(json.dumps(value))
            note.chmod(mode)
        put({"version": 1, "members": [a.id, "f" * 16], "source": "manual", "until": now + 60})
        self.assertEqual(self.home.presence(now), {a.id})
        self.assertIsNone(self.home.presence(now + 61))
        put({"version": 1, "members": [a.id], "source": "manual", "until": now + eh.PRESENCE_TTL + 1})
        self.assertIsNone(self.home.presence(now))
        put({"version": 1, "members": [a.id], "source": "manual", "until": now + 60}, 0o644)
        self.assertIsNone(self.home.presence(now))
        put({"version": 2, "members": [a.id], "source": "manual", "until": now + 60})
        self.assertIsNone(self.home.presence(now))
        note.write_text("{")
        note.chmod(0o600)
        self.assertIsNone(self.home.presence(now))


class ScreenAndSpacesTest(unittest.TestCase):
    def test_screen_line_names_who_and_fits_the_device(self):
        two = Fake(("ノエル", E[0]), ("かいや", E[1]))
        self.assertEqual(eh.screen_line(two, eh.Decision("person", A), "タイマー"), "ノエル｜タイマー")
        self.assertEqual(eh.screen_line(two, eh.Decision("ask", B), "タイマー"), "かいやさん？｜タイマー")
        self.assertEqual(eh.screen_line(two, eh.Decision("guest", None), "タイマー"), "ゲスト｜タイマー")
        long = eh.screen_line(two, eh.Decision("ask", A), "長" * 60)
        self.assertLessEqual(len(long.encode()), eh.SCREEN_BYTES)
        self.assertTrue(long.endswith("…") and long.startswith("ノエルさん？｜"))

    def test_spaces_split_folders_and_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            s = eh.Spaces(Path(tmp))
            self.assertEqual(s.key(eh.Decision("guest", None)), "guest")
            self.assertEqual(s.key(eh.Decision("ask", A)), A)
            s.remember(A, "タイマー作って")
            s.remember(A, "口座番号を入れて")
            s.remember(A, "15分に変更して")
            s.remember(A, "090-1234-5678に電話して")
            s.remember(A, "ｎｏｅｌｌｅ＠example.comへ")
            s.remember("guest", "ゲストの依頼")
            lines = [json.loads(x) for x in (Path(tmp) / "People" / A / "history.jsonl").read_text().splitlines()]
            hidden = "（内容は記録しません）"
            self.assertEqual([x["request"] for x in lines], ["タイマー作って", hidden, "15分に変更して", hidden, hidden])
            s.keep(A, "<html>A</html>")
            s.keep("guest", "<html>guest</html>")
            self.assertEqual((s.last(A), s.last("guest"), s.last(B)), ("<html>A</html>", "", ""))
            self.assertEqual(stat.S_IMODE((Path(tmp) / "People" / A / "history.jsonl").stat().st_mode), 0o600)
            self.assertFalse((Path(tmp) / "Guest" / "history.jsonl").exists())
            self.assertEqual(s.folder("guest"), Path(tmp) / "Guest")


class ListenTest(unittest.TestCase):
    def test_full_short_and_none_evidence(self):
        class Encoder:
            calls = 0
            def encode(self, x):
                Encoder.calls += 1
                return probe(.9)
        rng = np.random.default_rng(35)
        voice = rng.normal(0, 1400, es.RATE * 3).astype("<i2").tobytes()
        self.assertEqual(eh.listen(Encoder(), bytes(32000) + voice + bytes(80000))[0], "full")
        self.assertEqual(Encoder.calls, 3)
        evidence, parts = eh.listen(Encoder(), bytes(32000) + voice[:64000] + bytes(32000))
        self.assertEqual((evidence, len(parts)), ("short", 1))
        self.assertEqual(eh.listen(Encoder(), bytes(32000)), ("none", ()))

    def test_encoder_failure_is_treated_as_no_voice(self):
        class Broken:
            def encode(self, x):
                raise RuntimeError("onnx")
        listener = eh.Listener(Fake(("ノエル", E[0]), ("かいや", E[1])), Broken(), Path("."))
        listener.household.declared = lambda text: (None, text)
        listener.household.presence = lambda: None
        rng = np.random.default_rng(1)
        pcm = bytes(32000) + rng.normal(0, 1400, es.RATE * 3).astype("<i2").tobytes() + bytes(80000)
        with contextlib.redirect_stdout(io.StringIO()):
            request, decision = listener.hear(pcm, lambda _: "タイマー作って")
        self.assertEqual((request, decision.kind), ("タイマー作って", "guest"))


class EveSessionTest(unittest.TestCase):
    """模擬の USB で、2 人の依頼が別々の保存先と直前の成果に分かれる事を確かめる。"""

    def setUp(self):
        import eve
        self.eve = eve
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.calls, self.rest = [], []
        self.real_generate = eve.generate
        def generate(request, previous, folder, *rest):
            self.rest.append(rest)
            self.calls.append((request, previous, folder))
            return f"<html>{request}</html>", "できました"
        patcher = [patch.object(eve, "generate", generate), patch.object(eve, "speak", lambda port, text: None)]
        for p in patcher:
            p.start()
            self.addCleanup(p.stop)

    def run_session(self, listener, heard, keys):
        class Pool:
            def submit(self, fn, *args):
                f = Future()
                try:
                    f.set_result(fn(*args))
                except Exception as error:
                    f.set_exception(error)
                return f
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
        turns = []
        for key in keys:
            turns += [b"EVE START", b"EVE PCM", b"EVE END", b"EVE READY 24 240 135 9 1", key]
        peer = Peer([b"EVE READY 24 240 135 9 1", *turns, b"EVE READY 24 240 135 9 1"])
        words = iter(heard)
        listener.hear = (lambda original: (lambda pcm, transcribe: original(pcm, lambda _: next(words))))(listener.hear)
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(StopIteration):
            self.eve.session(peer, Pool(), household=listener)
        self.sent = peer.sent
        return [x.decode().strip() for x in peer.sent if x.startswith(b"EVE ASK ")]

    def listener(self, probes):
        two = Fake(("ノエル", E[0]), ("かいや", E[1]))
        two.declared = lambda text: (None, text)
        two.presence = lambda: None
        listener = eh.Listener(two, None, self.base)
        queue = iter(probes)
        patcher = patch.object(eh, "listen", lambda encoder, pcm: next(queue))
        patcher.start()
        self.addCleanup(patcher.stop)
        return listener

    def test_two_people_never_share_a_folder_or_previous_draft(self):
        listener = self.listener([full(probe(.8, .1)), full(probe(.1, .8)), full(probe(.8, .1))])
        asks = self.run_session(listener, ["タイマー作って", "画像を作って", "15分に変更して"],
                                [b"EVE BUILD"] * 3)
        self.assertEqual(asks, ["EVE ASK ノエル｜タイマー作って", "EVE ASK かいや｜画像を作って",
                                "EVE ASK ノエル｜15分に変更して"])
        folders = [c[2] for c in self.calls]
        self.assertEqual(folders, [self.base / "People" / A, self.base / "People" / B, self.base / "People" / A])
        self.assertEqual([c[1] for c in self.calls], ["", "", "<html>タイマー作って</html>"])
        history = (self.base / "People" / B / "history.jsonl").read_text()
        self.assertIn("画像を作って", history)
        self.assertNotIn("タイマー", history)

    def test_hidden_agent_request_and_question_are_both_rejected_before_enter(self):
        # Both utterances fit Whisper's 48 characters. Adding the speaker hides the verb.
        prefix = "私が毎週月曜日に今週の予定を整理して、朝一番に家族全員が読むための短い文章を用意する"
        requests = [prefix + "係を作って", prefix + "方法は何"]
        listener = self.listener([full(probe(.6, .55))] * 2)
        spoken = []
        with patch.object(self.eve, "speak", lambda port, text: spoken.append(text)):
            asks = self.run_session(listener, requests, [b"EVE BUILD"] * 2)
        self.assertEqual(asks, [])
        self.assertEqual(self.calls, [])
        self.assertEqual(list(self.base.iterdir()), [])
        self.assertEqual([s for s in self.sent if s != b"EVE PING\n"], [b"EVE SHORT\n", b"EVE FAIL\n"] * 2)
        self.assertEqual(spoken, ["短く話し直してください。"] * 2)

    def test_one_byte_over_then_exact_fit_accepts_only_new_complete_text(self):
        listener = self.listener([full(probe(.6, .55))] * 2)
        fits = "文" * 42 + "…"
        prompt = "ノエルさん？｜" + fits
        self.assertEqual(len(prompt.encode()), eh.SCREEN_BYTES)
        asks = self.run_session(listener, [fits + "a", fits], [b"EVE BUILD"] * 2)
        self.assertEqual(asks, ["EVE ASK " + prompt])
        self.assertEqual(self.calls, [(fits, "", self.base / "People" / A)])
        self.assertEqual(self.sent.count(b"EVE SHORT\n"), 1)
        self.assertEqual(self.sent.count(b"EVE SAVED\n"), 1)

    def test_ask_then_cancel_runs_nothing_and_guest_keeps_no_history(self):
        listener = self.listener([full(probe(.6, .55)), full(probe(.1, .05)), full(probe(.1, .05))])
        asks = self.run_session(listener, ["タイマー作って", "天気は？", "15分に変更して"],
                                [b"EVE CANCEL", b"EVE BUILD", b"EVE BUILD"])
        self.assertEqual(asks, ["EVE ASK ノエルさん？｜タイマー作って", "EVE ASK ゲスト｜天気は？",
                                "EVE ASK ゲスト｜15分に変更して"])
        # ゲストは直前の成果を持ち越さない。
        self.assertEqual(self.calls, [("天気は？", "", self.base / "Guest"), ("15分に変更して", "", self.base / "Guest")])
        self.assertFalse(any((self.base / "People").glob("*/history.jsonl")) if (self.base / "People").exists() else False)
        self.assertFalse((self.base / "Guest" / "history.jsonl").exists())
        # ゲストの成果は番号も残さない（最後の値が keep）。依頼ごとの番号は別。
        self.assertEqual([rest[3:] for rest in self.rest], [(False,), (False,)])
        self.assertEqual(len({rest[1] for rest in self.rest}), 2)

    def test_an_unwritable_history_is_told_and_does_not_silence_the_answer(self):
        spoken = []
        def speak(port, text):
            spoken.append(text)
            if text == "できました" and len(spoken) > 2:
                raise ValueError("Playback stopped")
        listener = self.listener([full(probe(.8, .1))] * 3)
        path = self.base / "People" / A / "history.jsonl"
        path.mkdir(parents=True)  # os.open for writing fails, whoever runs the test
        with patch.object(self.eve, "speak", speak):
            self.run_session(listener, ["カウンターを作って", "短く直して", "色を変えて"], [b"EVE BUILD"] * 3)
        lost = "依頼の履歴は残せませんでした。"
        # 答えの読み上げが途中で止まっても、残せなかった事は別に伝える。
        self.assertEqual(spoken, ["できました", lost] * 3)
        self.assertEqual([x.decode() for x in self.sent if x.startswith(b"EVE SAVED")],
                         [f"EVE SAVED Mac に保存しました。{lost}\n"] * 3)
        self.assertNotIn(b"EVE FAIL\n", self.sent)
        # 直前の成果は、履歴が書けなくても続けて直せる。
        self.assertEqual(self.calls[1][1], "<html>カウンターを作って</html>")

    def test_what_was_left_is_not_repeated_for_the_next_answer(self):
        page = dict(kind="code", id="x", edits=0, request="赤く", content="<html></html>")
        left = "10回で止めました。残り1つ: 色"
        def generate(request, previous, folder, *rest):
            self.calls.append((request, previous, folder))
            return (previous, "晴れです。") if previous else (dict(page, left=left), left)
        listener = self.listener([full(probe(.8, .1))] * 2)
        with patch.object(self.eve, "generate", generate):
            self.run_session(listener, ["赤くして", "天気は？"], [b"EVE BUILD"] * 2)
        self.assertEqual([x.decode() for x in self.sent if x.startswith(b"EVE SAVED")], [f"EVE SAVED {left}\n", "EVE SAVED\n"])
        self.assertEqual(self.calls[1][1], page)

    def test_agent_name_and_edit_stay_with_the_person_who_made_it(self):
        made = dict(kind="agent", id="1", edits=0, request="文章を整える係を作って")
        def generate(request, previous, folder, *rest):
            self.calls.append((request, previous, folder))
            return made, self.eve.created("整える")
        listener = self.listener([full(probe(.8, .1)), full(probe(.1, .8)), full(probe(.8, .1))])
        with patch.object(self.eve, "generate", generate):
            self.run_session(listener, ["文章を整える係を作って", "短く直して", "短く直して"], [b"EVE BUILD"] * 3)
        self.assertEqual([c[1] for c in self.calls], ["", "", made])
        self.assertIn("EVE SAVED つくった: 整える\n".encode(), self.sent)

    def test_a_reconnect_forgets_the_draft_in_memory(self):
        listener = self.listener([full(probe(.8, .1)), full(probe(.8, .1))])
        hear = listener.hear
        self.run_session(listener, ["タイマー作って"], [b"EVE BUILD"])
        listener.hear = hear
        self.run_session(listener, ["短く直して"], [b"EVE BUILD"])
        self.assertEqual([c[1] for c in self.calls], ["", ""])

    def test_a_guest_never_edits_the_timer_of_an_earlier_guest(self):
        seen = []
        def focus(request, previous, folder):
            seen.append(bool(previous))
            return "card", "ok"
        with patch.object(self.eve, "build_focus", focus):
            for keep in (True, False):
                self.real_generate("15分に変えて", "", self.base, keep=keep)
        self.assertEqual(seen, [False, True])

    def test_continuing_after_a_reconnect_opens_only_ones_own_result(self):
        lr = self.eve.last_result
        for person in ("a", "b"):
            (self.base / person).mkdir()
        name = "Eve-20261225-120000-abcdef.html"
        (self.base / "a" / name).write_text("<html>a</html>")
        lr.remember(self.base / "a", dict(kind="code", id=name, edits=1))
        self.assertEqual(lr.resume("続きから直して", "", self.base / "a")["content"], "<html>a</html>")
        lr.remember(None, dict(kind="code", id=name, edits=1))
        for folder in (self.base / "b", None):
            with self.assertRaises(lr.Refused):
                lr.resume("続きから直して", "", folder)


class SessionUiTest(unittest.TestCase):
    def test_household_trial_enrolls_then_identifies_without_learning(self):
        import speaker_session as ui
        with tempfile.TemporaryDirectory() as tmp:
            home = eh.Household(Path(tmp) / "household")
            takes = iter([E[0] + .3 * E[10], E[0] + .3 * E[11], E[0] + .3 * E[12]])
            class Encoder:
                def __call__(self, pcm):
                    return es.unit(next(takes))
                def encode(self, x):
                    return probe(.8, .1)
            trial = ui.HouseholdTrial(home, Encoder(), home.begin("ノエル"))
            with contextlib.redirect_stdout(io.StringIO()), patch.object(ui, "journal", None):
                for n in range(3):
                    self.assertIn("見本", trial.ask(b"x"))
                    trial.confirm()
                self.assertIsNone(trial.enrollment)
                before = {p.name: p.read_bytes() for p in home.root.iterdir()}
                rng = np.random.default_rng(2)
                pcm = bytes(32000) + rng.normal(0, 1400, es.RATE * 3).astype("<i2").tobytes() + bytes(80000)
                self.assertEqual(trial.ask(pcm), "誰の声か照合する")
                self.assertEqual(trial.confirm()[0], "ノエルさんの声")
                self.assertEqual(before, {p.name: p.read_bytes() for p in home.root.iterdir()})
                self.assertEqual(trial.ask(bytes(100)), "録音をやり直します")
                self.assertEqual(trial.confirm()[0], "録り直してください")
            for title in [ui.nick("八文字の呼び名で", 6) + "さんを登録", ui.nick("八文字の呼び名で", 8) + "さん？"]:
                self.assertLessEqual(len(title), 12)


if __name__ == "__main__":
    unittest.main()
