"""READMEの図（HTML）を画像に書き出す。

使い方（リポジトリのルートで）:
    python3 docs/assets/readme/2026-12/src/render.py figure-compute 1.25
    python3 docs/assets/readme/2026-12/src/render.py figure-sharing 1.25
    python3 docs/assets/readme/2026-12/src/render.py tile-compute 1

1 つ目は src/ の中の HTML の名前（.html なし）。2 つ目は倍率。
出来た画像は 1 つ上のフォルダに <名前>.webp で置く。

要る物: Python の playwright と Pillow、Chrome、フォント Inter と Noto Sans JP。
フォントが無いと字の形と折り返しが変わるので、書き出す前に入れる（task 193 の 3 章）。
"""
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
name = sys.argv[1]
scale = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
source = here / f"{name}.html"
png = here / f".{name}.png"
out = here.parent / f"{name}.webp"

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
    page = browser.new_context(viewport={"width": 1700, "height": 1100}, device_scale_factor=scale).new_page()
    page.goto(source.as_uri())
    page.wait_for_timeout(600)
    # 角の外側を透明にして、GitHub の明るい画面でも暗い画面でも角丸に見せる。
    page.locator("#figure").screenshot(path=str(png), omit_background=True)
    browser.close()

image = Image.open(png)
image.save(out, "WEBP", quality=90, method=6)
png.unlink()
print(out, image.size)
