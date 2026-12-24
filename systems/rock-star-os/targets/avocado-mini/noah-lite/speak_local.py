"""Kokoro Japanese, stdin -> mono signed PCM at 16 kHz."""
import json
import re
import sys
from pathlib import Path
import numpy as np
import onnxruntime as ort
import unidic
import unidic_lite
from scipy.signal import butter, lfilter, resample_poly, sosfilt

unidic.DICDIR = unidic_lite.DICDIR
from misaki.ja import JAG2P
from install_voice import DEST

text = sys.stdin.read().strip()
g2p = JAG2P()
vocab = json.loads((DEST / "tokenizer.json").read_text())["model"]["vocab"]
# Audition 3: blend timbre only, keeping Kumo's Japanese prosody.
style = np.fromfile(DEST / "voices/jm_kumo.bin", dtype=np.float32).reshape(510, 256)
fenrir = np.fromfile(DEST / "voices/am_fenrir.bin", dtype=np.float32).reshape(510, 256)
style[:, :128] = .45 * style[:, :128] + .55 * fenrir[:, :128]
session = ort.InferenceSession(str(DEST / "onnx/model_quantized.onnx"), providers=["CPUExecutionProvider"])
# Keep a single model session, but give each sentence its own cadence.
sentences = re.findall(r"[^。！？!?\n]+[。！？!?]*", text)
if not 1 <= len(sentences) <= 8:
    raise ValueError("Invalid sentence count")
parts = []
total = 0
for i, sentence in enumerate(sentences):
    phones, _ = g2p(sentence.strip().replace("何を", "なにを"))
    tokens = [vocab[ch] for ch in phones if ch in vocab]
    total += len(tokens)
    if not tokens or total >= 510:
        raise ValueError("Bad utterance length")
    last = i == len(sentences) - 1
    audio = session.run(None, {
        "input_ids": np.array([[0, *tokens, 0]], np.int64),
        "style": style[[len(tokens)-1]],
        "speed": np.array([1.04 * (.98 if last and i else 1)], np.float32)
    })[0]
    wave = resample_poly(audio.ravel(), 200, 297)
    active = np.flatnonzero(np.abs(wave) > 0.006)
    if not active.size or not np.isfinite(wave).all():
        raise ValueError("Invalid speech")
    wave = wave[max(0, active[0]-550):active[-1]+1100]
    if parts:
        parts.append(np.zeros(2880))
    parts.append(wave)
samples = np.concatenate(parts)
peak = float(np.max(np.abs(samples)))
if not 0.01 < peak < 10 or len(samples)>160000:
    raise ValueError("Invalid speech")

def equalize(signal, hz, db, q):
    w = 2 * np.pi * hz / 16000
    a, g, c = np.sin(w) / (2 * q), 10 ** (db / 40), -2 * np.cos(w)
    return lfilter([1+a*g, c, 1-a*g], [1+a/g, c, 1-a/g], signal)


# Same speaker EQ and soft limiting as Clear-3. Keep the pre-EQ RMS ceiling.
samples *= min(115 / np.percentile(np.abs(samples), 99.93), 21 / np.std(samples))
filtered = sosfilt(butter(2, 100, 'highpass', fs=16000, output='sos'), samples)
filtered = equalize(equalize(filtered, 340, -1.6, .86), 2450, 2.8, .85)
filtered *= min(1, np.linalg.norm(samples) / np.linalg.norm(filtered))
pcm = np.rint(120 * np.tanh(filtered / 120)).astype('int8')
sys.stdout.buffer.write(pcm.tobytes())
