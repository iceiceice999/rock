"""Run offline with the installed CLIP weights and the two supplied PNG fixtures."""
import sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from image_prompt import description
from image_quality import ImageCheck

subject, prompt = description("Generate an image of a blue sea.")
assert subject == "a blue sea" and "horizon" in prompt and "waves" in prompt
assert description("a red sunset over the ocean")[1].startswith("a red sunset")
assert description("Draw a blue sea turtle.")[0] == "blue sea turtle"
assert description("Create an image of a peony.") == ("a peony", "a peony")
assert description("An underwater ocean portrait")[1] == "An underwater ocean portrait"
check = ImageCheck()
assert check.score(Image.new("RGB", (512, 320), "blue"), subject) < 0
if len(sys.argv) == 3:
    with Image.open(sys.argv[1]) as broken, Image.open(sys.argv[2]) as sea:
        assert check.score(broken, subject) < 0 < check.score(sea, subject)
print("PASS: prompt and image checks")
