"""Local 1:1 speaker comparison. A similarity result is never an authorization."""
import hashlib
import os
from pathlib import Path
import stat
import tempfile

import numpy as np

MODEL_SHA = "7bb2f06e9df17cdf1ef14ee8a15ab08ed28e8d0ef5054ee135741560df2ec068"
RATE = 16000
DIM = 256
MATCH = 0.50
LOW = 0.32
CONSISTENT = 0.30
ROOT = Path.home() / "Library/Application Support/NoahCardputer/EveSpeaker"


class Retry(ValueError):
    pass


def unit(v):
    v = np.asarray(v, dtype=np.float32)
    length = np.linalg.norm(v)
    if v.shape != (DIM,) or not np.isfinite(length) or length < 1e-7:
        raise Retry("invalid")
    return v / length


def classify(score):
    if not np.isfinite(score):
        return "uncertain"
    return "match" if score >= MATCH else "different" if score < LOW else "uncertain"


def speech(pcm, *, split=False):
    # Cardputer mono, 16-bit little endian. Reject very short, quiet or clipped takes.
    if len(pcm) % 2 or len(pcm) > 20 * RATE or len(pcm) < 4 * RATE:
        raise Retry("short")
    x = np.frombuffer(pcm, dtype='<i2').astype(np.float32)
    if np.mean(np.abs(x) >= 32760) > .02:
        raise Retry("clipped")
    x -= x.mean()
    frames = x[:len(x)//320*320].reshape(-1, 320)
    energy = np.sqrt(np.var(frames, axis=1))
    lo, hi = np.percentile(energy, [10, 95])
    if hi < 24 or hi < 1.8 * lo:
        raise Retry("quiet")
    active = np.flatnonzero(energy > max(12, hi * .065, min(2 * lo, hi * .24)))
    if len(active) < 60:
        raise Retry("short")
    start = max(0, active[0]-6)*320
    stop = (active[-1]+7)*320
    if not split:
        return x[start:stop]
    # Split at the median active frame, so long pauses do not decide the split.
    if len(active) < 120:
        raise Retry("short")
    mid = active[len(active)//2] * 320
    return x[start:stop], x[start:mid], x[mid:stop]


def consensus(owner, whole, first, last):
    """Only confirm a verdict if both parts support it. Score is the full take."""
    score = float(whole @ owner)
    a, b = float(first @ owner), float(last @ owner)
    if (not np.isfinite([score, a, b]).all() or float(first @ last) < .20
            or abs(a - b) > .35):
        return "uncertain", score
    verdict = classify(score)
    if verdict == "match" and min(a, b) < LOW:
        return "uncertain", score
    if verdict == "different" and max(a, b) >= MATCH:
        return "uncertain", score
    return verdict, score


class Encoder:
    def __init__(self, root=ROOT):
        import kaldi_native_fbank as knf
        import onnxruntime as ort
        ort.disable_telemetry_events()
        payload = (root / "model.onnx").read_bytes()
        if hashlib.sha256(payload).hexdigest() != MODEL_SHA:
            raise ValueError("WeSpeaker model checksum mismatch")
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 2
        opt.inter_op_num_threads = 1
        self.net = ort.InferenceSession(payload, opt, providers=["CPUExecutionProvider"])
        self.knf = knf

    def __call__(self, pcm):
        return self.encode(speech(pcm))

    def verify(self, owner, pcm):
        parts = speech(pcm, split=True)
        return consensus(owner, *(self.encode(x) for x in parts))

    def encode(self, x):
        opts = self.knf.FbankOptions()
        opts.frame_opts.samp_freq = RATE
        opts.frame_opts.frame_length_ms = 25
        opts.frame_opts.frame_shift_ms = 10
        opts.frame_opts.dither = 0
        opts.mel_opts.num_bins = 80
        fb = self.knf.OnlineFbank(opts)
        fb.accept_waveform(RATE, x.tolist())
        fb.input_finished()
        feats = np.stack([fb.get_frame(i) for i in range(fb.num_frames_ready)])
        feats -= feats.mean(axis=0, keepdims=True)
        return unit(self.net.run(["embs"], {"feats": feats[None].astype("float32")})[0][0])


class Profile:
    """Only the normalized centroid of three accepted takes persists, never PCM."""
    def __init__(self, root=ROOT):
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        st = root.lstat()
        if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
            raise PermissionError("private speaker directory required")
        self.path = root / "owner-v1.bin"
        self.pending = []
        self.owner = None
        if self.path.is_symlink():
            raise PermissionError("invalid owner profile")
        if self.path.exists():
            st = self.path.stat()
            if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
                raise PermissionError("invalid profile permissions")
            data = self.path.read_bytes()
            if len(data) != 64 + DIM * 4 or data[:32] != bytes.fromhex(MODEL_SHA) or hashlib.sha256(data[:-32]).digest() != data[-32:]:
                raise ValueError("Invalid profile")
            self.owner = unit(np.frombuffer(data[32:-32], dtype="<f4"))

    def enroll(self, vector):
        if self.owner is not None or self.path.exists():
            raise ValueError("Already enrolled")
        vector = unit(vector)
        if any(float(vector @ p) < CONSISTENT for p in self.pending):
            raise Retry("inconsistent")
        if any(float(vector @ p) > .99995 for p in self.pending):
            raise Retry("duplicate")
        if len(self.pending) < 2:
            self.pending.append(vector.copy())
            return len(self.pending)
        center = unit(np.mean([*self.pending, vector], axis=0))
        data = bytes.fromhex(MODEL_SHA) + center.astype('<f4').tobytes()
        fd, name = tempfile.mkstemp(dir=self.path.parent)
        try:
            with os.fdopen(fd, "wb") as out:
                out.write(data+hashlib.sha256(data).digest())
                out.flush()
                os.fsync(out.fileno())
            os.link(name, self.path)
        finally:
            os.unlink(name)
        self.owner = center
        self.pending.clear()
        return 3

    def compare(self, vector):
        if self.owner is None:
            raise ValueError("Not enrolled")
        score = float(unit(vector) @ self.owner)
        return classify(score), score
