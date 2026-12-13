"""Offline text-to-image worker. No downloads or user-supplied code."""
import os
import sys
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", PYTORCH_ENABLE_MPS_FALLBACK="1")
import torch
from diffusers import StableDiffusionPipeline, DPMSolverMultistepScheduler
from PIL import ImageStat
from install_image import DEST, REV


def render(prompt, path):
    if (DEST / ".verified").read_text() != REV or not prompt or len(prompt) > 500:
        raise ValueError("Model or prompt unavailable")
    if not torch.backends.mps.is_available():
        raise RuntimeError("Apple GPU unavailable")
    pipe = StableDiffusionPipeline.from_pretrained(
        str(DEST), variant="fp16", torch_dtype=torch.float32,
        use_safetensors=True, local_files_only=True)
    pipe.scheduler = DPMSolverMultistepScheduler.from_config(pipe.scheduler.config, use_karras_sigmas=True)
    pipe.to("mps")
    pipe.enable_attention_slicing()
    pipe.set_progress_bar_config(disable=True)
    with torch.inference_mode():
        result = pipe(prompt, width=512, height=320, num_inference_steps=16, guidance_scale=7,
                      negative_prompt="blurry, distorted, watermark, captions, low resolution")
    if result.nsfw_content_detected != [False]:
        raise ValueError("Image withheld")
    image = result.images[0]
    if image.size != (512, 320) or max(ImageStat.Stat(image).stddev) < 3:
        raise ValueError("Blank frame")
    with path.open("xb") as f:
        image.save(f, format="PNG")


if __name__ == "__main__":
    render(sys.stdin.read().strip(), Path(sys.argv[1]))
