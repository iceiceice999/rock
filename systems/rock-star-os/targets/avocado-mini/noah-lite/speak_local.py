"""Kokoro Japanese, stdin -> mono signed PCM at 16 kHz."""
import json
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
phones, _ = JAG2P()(text)
vocab = json.loads((DEST / "tokenizer.json").read_text())["model"]["vocab"]
tokens = [vocab[ch] for ch in phones if ch in vocab]
if not 1 <= len(tokens) < 510:
    raise ValueError("Bad utterance length")
style = np.fromfile(DEST / "voices/jf_alpha.bin", dtype=np.float32).reshape(-1, 256)
session = ort.InferenceSession(str(DEST / "onnx/model_quantized.onnx"), providers=["CPUExecutionProvider"])
audio = session.run(None, {"input_ids":np.array([[0,*tokens,0]],np.int64),
                           "style":style[[len(tokens)-1]], "speed":np.array([1.03], np.float32)})[0]
samples = resample_poly(audio.ravel(), 2, 3)
peak = float(np.max(np.abs(samples)))
if not 0.01 < peak < 10 or len(samples)>160000:
    raise ValueError("Invalid speech")
sys.stdout.buffer.write(np.clip(samples * (117/peak), -127, 127).astype("int8").tobytes())
