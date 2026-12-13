"""Check that the visible crop matches the subject better than common rendering failures."""
from PIL import Image, ImageOps, ImageStat
import torch
from transformers import CLIPModel, CLIPProcessor
from install_image import CLIP_DIR, CLIP_REV

ARTIFACTS = ["a corrupted image of horizontal stripes and rectangular blocks",
             "a blank screen", "unrecognizable random static noise"]


class ImageCheck:
    def __init__(self):
        if (CLIP_DIR / ".verified").read_text() != CLIP_REV:
            raise ValueError("CLIP snapshot unavailable")
        self.processor = CLIPProcessor.from_pretrained(str(CLIP_DIR), local_files_only=True, use_fast=False)
        self.model = CLIPModel.from_pretrained(str(CLIP_DIR), local_files_only=True,
                                               weights_only=True).eval()

    @torch.inference_mode()
    def score(self, image, subject):
        if image.size != (512, 320) or max(ImageStat.Stat(image).stddev) < 3:
            return -100.0
        crop = ImageOps.fit(image.convert("RGB"), (240, 135), method=Image.Resampling.LANCZOS)
        inputs = self.processor(text=[subject, *ARTIFACTS], images=crop,
                                return_tensors="pt", padding=True, truncation=True, max_length=77)
        scores = self.model(**inputs).logits_per_image[0]
        return float(scores[0] - scores[1:].max())
