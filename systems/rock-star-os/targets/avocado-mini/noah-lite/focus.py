"""Local Noah timer. Only the trusted parameterized template opens automatically."""
import json
from pathlib import Path
import subprocess


def build_focus(request, previous, folder):
    if not any(word in request for word in ('タイマ','ダーク','夜間','円','リング','丸く','分')):
        return None
    result = subprocess.run(
        ['node', '--experimental-strip-types', str(Path(__file__).with_name('focus-cli.mjs'))],
        input=json.dumps(dict(root=str(folder), request=request, allowEdit=not previous)),
        capture_output=True, text=True, check=True, timeout=10)
    job = json.loads(result.stdout)
    if not job:
        return None
    path = Path(job['path'])
    print('NOAH FOCUS', job['id'], job['revision'], flush=True)
    # 聞き分けありでは、話した人ごとの People/<ID>/ や Guest/ が保存先になる。
    if Path.home() / 'Documents' / 'Eve-Cardputer' in (folder, *folder.parents):
        try:
            subprocess.run(['open', '-a', 'Google Chrome', str(path)], check=True, timeout=5)
        except (OSError, subprocess.SubprocessError):
            print('Preview unavailable, version saved', flush=True)
    from PIL import Image, ImageDraw, ImageFont
    dark = job['dark']
    im = Image.new('RGB',(512,320),'#071e36' if dark else '#c3eaff')
    draw = ImageDraw.Draw(im)
    ink = 'white' if dark else '#092e46'
    font = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
    def label(y, value, size):
        draw.text((256,y),value,font=ImageFont.truetype(font,size),fill=ink,anchor='mm')
    label(55, 'NOAH   /   OCEAN FOCUS', 25)
    if job['ring']:
        draw.ellipse((177,78,335,236), outline='#00b9bc',width=6)
    label(155, str(job['minutes']).zfill(2)+':00',46 if job['ring'] else 82)
    label(263, job['id'][:8]+'   /   v'+str(job['revision'])+'   /   ENTER: BACK', 21)
    card = path.with_name('preview.png')
    im.save(card)
    return card, '集中タイマーができました。初版はノアに保存してあります。' if job['revision']==1 else 'タイマーを更新しました。変更はノアに保存してあります。'
