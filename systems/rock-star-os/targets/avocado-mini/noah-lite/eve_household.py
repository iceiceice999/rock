"""Eve の聞き分け: 登録した家族のうち、誰が話したかを Mac の中だけで決める。

結果が決めるのは「誰の履歴と保存先を使うか」だけ。本人認証、承認、支払、署名、
鍵、Noah のアカウントの切り替えには使わない（docs/services/eve-who-spoke.md）。
声の特徴は登録した人ごとの平均 1 件だけを残す。録音、比べた時の特徴、類似度は残さない。
"""
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import time
import unicodedata
import uuid

import numpy as np

from eve_speaker import CONSISTENT, DIM, LOW, MATCH, MODEL_SHA, ROOT, Retry, classify, consensus, speech, unit

HOME = ROOT / "household"
MAX_MEMBERS = 6
# 一番近い人と二番目の人の差が、これより小さい時は決めずに聞き返す。試作用の値。
MARGIN = 0.10
# 在室の知らせは、書いた時から最長 10 分だけ使う。古い知らせで候補を絞らない。
PRESENCE_TTL = 600
NAME_LIMIT = 8
BAD_NAME = re.compile(r"[\s｜|:：/\\]")
MEMBER_ID = re.compile(r"[0-9a-f]{16}")
# 名乗りは「ノエルです」「ノエルだよ」「ノエルとして」の形だけを受ける。「ノエルは、…」「ノエル、…」は
# 人の話や呼びかけでもあるので、名乗りにしない（声が保留の時に、その人の記憶へ入らないように）。
HONORIFIC = r"(?:さん|ちゃん|くん|様|さま)?"
TAIL = r"(?:です|でーす|だよ|だけど|だけれど|として)"
SEPARATOR = r"[、,。.!！?？\s]+"


def fold(text):
    """名前を比べるための形。1 文字を必ず 1 文字に写すので、位置がずれない。"""
    out = []
    for c in unicodedata.normalize("NFKC", text):
        lower = c.lower()
        c = lower if len(lower) == 1 else c
        if "ァ" <= c <= "ヶ":
            c = chr(ord(c) - 0x60)
        out.append(c)
    return "".join(out)


def check_name(value):
    if not isinstance(value, str):
        raise ValueError("name")
    value = unicodedata.normalize("NFKC", value).strip()
    if not value or len(value) > NAME_LIMIT or BAD_NAME.search(value) or not value.isprintable():
        raise ValueError("呼び名は空白や記号を除いた 8 文字以内にしてください")
    return value


def _private_dir(path):
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    st = path.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise PermissionError("private household directory required")


def _private_file(path):
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise PermissionError("invalid household file permissions")


def _write(path, data):
    fd, name = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        os.replace(name, path)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise


def _template(member_id, center):
    data = bytes.fromhex(MODEL_SHA) + member_id.encode("ascii") + unit(center).astype("<f4").tobytes()
    return data + hashlib.sha256(data).digest()


def _read_template(path, member_id):
    if path.is_symlink() or not path.exists():
        raise ValueError("missing voice template")
    _private_file(path)
    data = path.read_bytes()
    if (len(data) != 32 + 16 + DIM * 4 + 32 or data[:32] != bytes.fromhex(MODEL_SHA)
            or data[32:48] != member_id.encode("ascii") or hashlib.sha256(data[:-32]).digest() != data[-32:]):
        raise ValueError("invalid voice template")
    return unit(np.frombuffer(data[48:-32], dtype="<f4"))


@dataclass(frozen=True)
class Member:
    id: str
    name: str
    aliases: tuple
    voice: np.ndarray


@dataclass(frozen=True)
class Decision:
    """kind は person（この人）・ask（この人？と聞き返す）・guest（記憶を使わない）。

    member は person ではその人、ask では一番近い候補。類似度や声の特徴は持たない。
    """
    kind: str
    member: str | None
    others: tuple = ()
    reason: str = ""
    evidence: str = "none"


class Household:
    """登録簿。どれか 1 人の見本が壊れていたら、全体を使わない（取り違えを防ぐ）。"""

    def __init__(self, root=HOME):
        self.root = Path(root)
        _private_dir(self.root)
        self.index = self.root / "members.json"
        self.members = {}
        if self.index.is_symlink():
            raise PermissionError("invalid household index")
        if not self.index.exists():
            return
        _private_file(self.index)
        raw = json.loads(self.index.read_text(encoding="utf-8"))
        if not isinstance(raw, dict) or raw.get("version") != 1 or not isinstance(raw.get("members"), list):
            raise ValueError("invalid household index")
        if len(raw["members"]) > MAX_MEMBERS:
            raise ValueError("too many members")
        seen = set()
        for item in raw["members"]:
            if not isinstance(item, dict) or set(item) != {"id", "name", "aliases"}:
                raise ValueError("invalid member entry")
            member_id = item["id"]
            if not isinstance(member_id, str) or not MEMBER_ID.fullmatch(member_id) or member_id in self.members:
                raise ValueError("invalid member id")
            if not isinstance(item["aliases"], list) or len(item["aliases"]) > 4:
                raise ValueError("invalid aliases")
            name = check_name(item["name"])
            aliases = tuple(check_name(a) for a in item["aliases"])
            for word in (name, *aliases):
                if fold(word) in seen:
                    raise ValueError("duplicate member name")
                seen.add(fold(word))
            self.members[member_id] = Member(member_id, name, aliases,
                                             _read_template(self.root / f"{member_id}.bin", member_id))

    def name(self, member_id):
        return self.members[member_id].name

    def find(self, word):
        """呼び名・別名・ID のどれかで 1 人を探す。"""
        key = fold(check_name(word)) if not MEMBER_ID.fullmatch(word or "") else word
        for member in self.members.values():
            if key == member.id or key in {fold(member.name), *map(fold, member.aliases)}:
                return member
        return None

    def _save_index(self, members):
        items = [{"id": m.id, "name": m.name, "aliases": list(m.aliases)} for m in members.values()]
        _write(self.index, json.dumps({"version": 1, "members": items}, ensure_ascii=False, indent=1).encode("utf-8"))

    def begin(self, name, aliases=()):
        if len(self.members) >= MAX_MEMBERS:
            raise ValueError(f"登録できるのは {MAX_MEMBERS} 人までです")
        name = check_name(name)
        # 別名は字形をそろえた形で重複を除く。重複が残ると、次の読み込みで登録簿全体が止まる。
        unique = {fold(name): None}
        for alias in map(check_name, aliases):
            unique.setdefault(fold(alias), alias)
        aliases = tuple(a for a in unique.values() if a is not None)
        if len(aliases) > 4:
            raise ValueError("別名は 4 つまでです")
        for word in (name, *aliases):
            if self.find(word):
                raise ValueError(f"「{word}」はもう登録されています")
        return Enrollment(self, name, aliases)

    def _add(self, name, aliases, center):
        member_id = uuid.uuid4().hex[:16]
        path = self.root / f"{member_id}.bin"
        _write(path, _template(member_id, center))
        members = dict(self.members)
        members[member_id] = Member(member_id, name, aliases, unit(center))
        try:
            self._save_index(members)
        except BaseException:
            path.unlink(missing_ok=True)
            raise
        self.members = members
        return members[member_id]

    def adopt(self, name, voice, aliases=()):
        """1 人用の照合モードで登録済みの見本を、録り直さずに家族の 1 人として引き継ぐ。"""
        enrollment = self.begin(name, aliases)
        center = unit(voice)
        enrollment.check_distinct(center)
        return self._add(enrollment.name, enrollment.aliases, center)

    def forget(self, word):
        member = self.find(word)
        if member is None:
            raise ValueError("その呼び名は登録されていません")
        members = {k: v for k, v in self.members.items() if k != member.id}
        self._save_index(members)
        (self.root / f"{member.id}.bin").unlink(missing_ok=True)
        self.members = members
        return member

    def presence(self, now=None):
        """在室の知らせ（present.json）から、今いると分かっている人の ID を返す。

        知らせが無い・古い・形が違う時は None（絞らない）。絞らない方が、判定は厳しくなる。
        """
        path = self.root / "present.json"
        now = time.time() if now is None else now
        try:
            if path.is_symlink() or not path.exists():
                return None
            _private_file(path)
            if path.stat().st_size > 4096:
                return None
            raw = json.loads(path.read_text(encoding="utf-8"))
            until = raw["until"]
            if (raw.get("version") != 1 or not isinstance(raw.get("members"), list)
                    or not isinstance(raw.get("source"), str) or type(until) not in (int, float)
                    or not now <= until <= now + PRESENCE_TTL):
                return None
            return {m for m in raw["members"] if isinstance(m, str) and m in self.members}
        except (OSError, ValueError, KeyError, TypeError, PermissionError):
            return None

    def declared(self, text):
        """「ノエルです、タイマー作って」の名乗りを読む。返すのは (ID または None, 名乗りを除いた依頼)。"""
        norm = unicodedata.normalize("NFKC", text).strip()
        folded = fold(norm)
        best = None
        for member in self.members.values():
            for word in (member.name, *member.aliases):
                match = re.match(re.escape(fold(word)) + r"\s*" + HONORIFIC + TAIL + SEPARATOR + r"(?=\S)", folded)
                if match and (best is None or match.end() > best[1]):
                    best = (member.id, match.end())
        if best is None:
            return None, norm
        return best[0], norm[best[1]:].strip()


class Enrollment:
    """同じ人が別の文を 3 回話す。3 回の平均だけを保存する。"""

    def __init__(self, household, name, aliases):
        self.household = household
        self.name = name
        self.aliases = aliases
        self.pending = []

    def check_distinct(self, vector):
        # 登録済みの人と区別できない声は登録しない。登録すると、いつまでも聞き分けられない。
        if any(float(vector @ m.voice) >= MATCH for m in self.household.members.values()):
            raise Retry("taken")

    def add(self, vector):
        vector = unit(vector)
        if any(float(vector @ p) < CONSISTENT for p in self.pending):
            raise Retry("inconsistent")
        if any(float(vector @ p) > .99995 for p in self.pending):
            raise Retry("duplicate")
        self.check_distinct(vector)
        if len(self.pending) < 2:
            self.pending.append(vector.copy())
            return len(self.pending)
        center = unit(np.mean([*self.pending, vector], axis=0))
        self.check_distinct(center)
        self.household._add(self.name, self.aliases, center)
        self.pending.clear()
        return 3


def listen(encoder, pcm):
    """声から比べるための特徴を作る。返すのは (証拠の強さ, 特徴の組)。

    full は全体と前半・後半の 3 つ、short は全体だけ、none は使える声が無い。
    """
    try:
        return "full", tuple(encoder.encode(x) for x in speech(pcm, split=True))
    except Retry:
        pass
    try:
        return "short", (encoder.encode(speech(pcm)),)
    except Retry:
        return "none", ()


def _verdicts(members, evidence, parts):
    if evidence == "full":
        return {m.id: consensus(m.voice, *parts) for m in members}
    if evidence == "short":
        return {m.id: (classify(float(parts[0] @ m.voice)), float(parts[0] @ m.voice)) for m in members}
    return {}


def identify(household, evidence, parts, *, present=None, declared=None):
    """誰が話したかを決める。迷ったら決めない。

    - person は、声が 1 人だけに近く、二番目との差が MARGIN 以上の時だけ。全体と前後半が
      そろった声（full）が要る。短い声（short）は、どれだけ近くても聞き返す。
    - 在室の知らせ（present）は候補を減らすだけ。いない人の声に近い時は聞き返す。
    - 名乗り（declared）は、声がその人と食い違わない時だけ受ける。声が別の人を指す時はゲスト。
    """
    members = list(household.members.values())
    if not members:
        return Decision("guest", None, reason="no-members", evidence=evidence)
    verdicts = _verdicts(members, evidence, parts)
    score = {k: v[1] for k, v in verdicts.items()}
    verdict = {k: v[0] for k, v in verdicts.items()}
    ids = [m.id for m in members]

    if declared is not None:
        if declared not in household.members:
            raise ValueError("unknown declared member")
        if evidence == "none":
            return Decision("ask", declared, reason="declared-unheard", evidence=evidence)
        clearer = [k for k in ids if k != declared and verdict[k] == "match"
                   and score[k] >= score[declared] + MARGIN]
        if verdict[declared] == "different" or clearer:
            return Decision("guest", None, reason="declared-mismatch", evidence=evidence)
        return Decision("person", declared, reason="declared", evidence=evidence)

    pool = ids if present is None else [k for k in ids if k in present]
    if evidence == "none":
        if len(pool) == 1:
            return Decision("ask", pool[0], reason="unheard", evidence=evidence)
        return Decision("guest", None, reason="unheard", evidence=evidence)

    ranked = sorted(pool, key=lambda k: score[k], reverse=True)
    outside = sorted((k for k in ids if k not in pool and verdict[k] == "match"), key=lambda k: score[k], reverse=True)
    matches = [k for k in ranked if verdict[k] == "match"]
    if outside:
        # 在室の知らせと声が食い違う。どちらも信じ切らずに聞き返す。
        best = sorted(matches + outside, key=lambda k: score[k], reverse=True)
        return Decision("ask", best[0], tuple(best[1:2]), "presence-conflict", evidence)
    if len(matches) == 1:
        top = matches[0]
        second = max((score[k] for k in pool if k != top), default=float("-inf"))
        runner = tuple(k for k in ranked if k != top)[:1]
        if score[top] - second < MARGIN:
            return Decision("ask", top, runner, "close", evidence)
        if evidence != "full":
            return Decision("ask", top, (), "short", evidence)
        narrowed = present is not None and len(pool) < len(ids)
        return Decision("person", top, (), "voice+presence" if narrowed else "voice", evidence)
    if len(matches) >= 2:
        return Decision("ask", matches[0], (matches[1],), "close", evidence)
    unsure = [k for k in ranked if verdict[k] == "uncertain"]
    if unsure:
        return Decision("ask", unsure[0], tuple(unsure[1:2]), "uncertain", evidence)
    return Decision("guest", None, reason="unknown-voice", evidence=evidence)


SCREEN_BYTES = 150  # 本体の表示欄は 159 バイト。余白を残す。


def screen_line(household, decision, request, *, confirmation=False):
    """省略は見本だけ。確定に使う文は話者と依頼が全部入る時だけ返す。"""
    if decision.kind == "person":
        head = household.name(decision.member) + "｜"
    elif decision.kind == "ask":
        head = household.name(decision.member) + "さん？｜"
    else:
        head = "ゲスト｜"
    room = SCREEN_BYTES - len(head.encode("utf-8"))
    body = request
    if len(body.encode("utf-8")) > room:
        if confirmation:
            return None
        while body and len((body + "…").encode("utf-8")) > room:
            body = body[:-1]
        body += "…"
    return head + body


# 履歴に文を残さない依頼。電話・口座・カードのような 4 桁以上の数字の並びも伏せる（「15分」は残す）。
SENSITIVE = re.compile(r"銀行|口座|本人確認|パスポート|暗証|住所|メール|電話|カード|認証|パスワード|[0-9０-９]{4,}|[@＠]|kyc|password|https?", re.I)


class Spaces:
    """話した人ごとの保存先と履歴。Mac の ~/Documents/Eve-Cardputer/People/<ID>/ に分ける。

    ゲストは Guest/ に保存するが、履歴は残さず、直前の成果も次へ持ち越さない。
    """

    def __init__(self, base):
        self.base = Path(base)
        self.previous = {}

    def key(self, decision, confirmed=True):
        if decision.kind == "guest" or not confirmed:
            return "guest"
        return decision.member

    def keep(self, key, value):
        """直前の成果を、その人の分として持つ。ゲストは持ち越さない。"""
        if key != "guest":
            self.previous[key] = value

    def last(self, key):
        return "" if key == "guest" else self.previous.get(key, "")

    def folder(self, key):
        path = self.base / ("Guest" if key == "guest" else Path("People") / key)
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        return path

    def remember(self, key, request):
        if key == "guest":
            return
        line = {"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                "request": "（内容は記録しません）" if SENSITIVE.search(request) else request}
        path = self.folder(key) / "history.jsonl"
        fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "a", encoding="utf-8") as out:
            out.write(json.dumps(line, ensure_ascii=False) + "\n")


class Listener:
    """通常の Eve から使う窓口。聞き取り（Whisper）と聞き分けを、同じ録音で 1 回ずつ行う。"""

    def __init__(self, household, encoder, base):
        self.household = household
        self.encoder = encoder
        self.spaces = Spaces(base)

    def hear(self, pcm, transcribe):
        text = transcribe(pcm)
        try:
            evidence, parts = listen(self.encoder, pcm)
        except Exception as error:  # 特徴を作れない時は、声の証拠なしとして厳しい側で決める。
            print("Eve 聞き分け: 声の特徴を作れません", type(error).__name__, flush=True)
            evidence, parts = "none", ()
        member, request = self.household.declared(text)
        if not request:
            raise ValueError("Repeat with a short request")
        decision = identify(self.household, evidence, parts,
                            present=self.household.presence(), declared=member)
        print("Eve 聞き分け:", decision.kind, decision.reason, decision.evidence, flush=True)
        return request, decision

    def line(self, decision, request):
        return screen_line(self.household, decision, request, confirmation=True)
