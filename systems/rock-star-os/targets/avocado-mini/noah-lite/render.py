"""Offline text-to-image worker. No downloads or user-supplied code."""
import os
import sys
import secrets
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", PYTORCH_ENABLE_MPS_FALLBACK="1")
import torch
from diffusers import StableDiffusionPipeline, DPMSolverMultistepScheduler
from PIL.PngImagePlugin import PngInfo
from image_prompt import description
from image_quality import ImageCheck
from install_image import DEST, REV


def render(prompt, path):
    if (DEST / ".verified").read_text() != REV or not prompt or len(prompt) > 500:
        raise ValueError("Model or prompt unavailable")
    if not torch.backends.mps.is_available():
        raise RuntimeError("Apple GPU unavailable")
    subject, prompt = description(prompt)
    check = ImageCheck()
    pipe = StableDiffusionPipeline.from_pretrained(
        str(DEST), variant="fp16", torch_dtype=torch.float32,
        use_safetensors=True, local_files_only=True)
    pipe.scheduler = DPMSolverMultistepScheduler.from_config(pipe.scheduler.config, use_karras_sigmas=True)
    pipe.to("mps")
    pipe.enable_attention_slicing()
    pipe.set_progress_bar_config(disable=True)
    seed = secrets.randbits(32)
    for attempt in range(3):
        current = (seed + attempt) % (2**32)
        torch.manual_seed(current)
        torch.mps.manual_seed(current)
        with torch.inference_mode():
            result = pipe(prompt, width=512, height=320, num_inference_steps=16, guidance_scale=7,
                          negative_prompt="blurry, distorted, watermark, captions, low resolution")
        if result.nsfw_content_detected != [False]:
            raise ValueError("Image withheld")
        image = result.images[0]
        margin = check.score(image, subject)
        if not margin > 0:
            continue
        info = PngInfo()
        info.add_text("seed", str(current))
        info.add_text("attempts", str(attempt + 1))
        info.add_text("clip_margin", f"{margin:.3f}")
        with path.open("xb") as f:
            image.save(f, format="PNG", pnginfo=info)
        return
    raise ValueError("No image passed the artifact check")


if __name__ == "__main__":
    render(sys.stdin.read().strip(), Path(sys.argv[1]))
