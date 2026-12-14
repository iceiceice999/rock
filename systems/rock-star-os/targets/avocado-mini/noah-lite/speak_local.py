"""Kokoro Japanese, stdin -> mono signed PCM at 16 kHz."""
import json
import re
import sys
from pathlib import Path
import numpy as np
import onnxruntime as ort
import unidic
import unidic_lite
from scipy.signal import resample_poly

unidic.DICDIR = unidic_lite.DICDIR
from misaki.ja import JAG2P
from install_voice import DEST

text = sys.stdin.read().strip()
g2p = JAG2P()
vocab = json.loads((DEST / "tokenizer.json").read_text())["model"]["vocab"]
style = np.fromfile(DEST / "voices/jf_alpha.bin", dtype=np.float32).reshape(-1, 256)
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
        "speed": np.array([0.98 if last else 1.01], np.float32)
    })[0]
    wave = resample_poly(audio.ravel(), 2, 3)
    active = np.flatnonzero(np.abs(wave) > 0.004)
    if not active.size or not np.isfinite(wave).all():
        raise ValueError("Invalid speech")
    wave = wave[max(0, active[0]-640):active[-1]+960]
    # A small pitch lift on the stressed phrase, then settle over the
    # last 300 ms. Preserve the model's question contour.
    if not sentence.endswith(("？", "?")):
        t = np.arange(len(wave))
        rate = np.interp(t, [0, len(t)*.32, max(len(t)*.5, len(t)-5600), len(t)],
                         [1, 1.035, 1, .945 if last else .99])
        timeline = np.cumsum(1/rate)-1
        wave = np.interp(np.arange(timeline[-1]+1), timeline, wave)
    if parts:
        parts.append(np.zeros(2880))
    parts.append(wave)
samples = np.concatenate(parts)
peak = float(np.max(np.abs(samples)))
if not 0.01 < peak < 10 or len(samples)>160000:
    raise ValueError("Invalid speech")
sys.stdout.buffer.write(np.clip(samples * (117/peak), -127, 127).astype("int8").tobytes())
