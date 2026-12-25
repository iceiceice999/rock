// X のタイムラインでの見え方を確かめるための図（X の画面の写しではない。重なりの位置だけを再現する）。
// 出どころ（二次情報）: 画像は 2:1 に切られ、画像の左下にタイトルが重なり、下に「From ドメイン」が出る。説明は出ない。
// 使い方: node xsim.cjs <出力.png> <カード.png> <タイトル> [幅 506|358]（Playwright が要る）
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [, , out, card, title, widthArg = '506'] = process.argv;
  const w = Number(widthArg);
  const font = fs.readFileSync(require('path').resolve(__dirname, '../../../../../public/fonts/noah-noto-sans-jp-regular.ttf')).toString('base64');
  const img = fs.readFileSync(card).toString('base64');
  const html = `<html><head><style>
    @font-face{font-family:"N";src:url(data:font/ttf;base64,${font});}
    body{margin:0;padding:18px;background:#fff;font-family:"N",sans-serif;width:${w}px}
    .note{font-size:12px;color:#536471;margin-bottom:10px;line-height:1.5}
    .card{position:relative;width:${w}px;height:${w / 2}px;border-radius:16px;overflow:hidden;border:1px solid #cfd9de;box-sizing:border-box}
    .card img{position:absolute;left:0;top:${-(w * 630 / 1200 - w / 2) / 2}px;width:${w}px;height:${w * 630 / 1200}px}
    .title{position:absolute;left:12px;bottom:12px;max-width:${w - 24 - 16}px;background:rgba(0,0,0,.77);color:#fff;font-size:13px;line-height:16px;padding:2px 8px 4px;border-radius:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .from{font-size:13px;color:#536471;margin-top:4px}
  </style></head><body>
    <div class="note">重なりの位置を確かめるための図（幅 ${w}px。X の画面の写しではありません）</div>
    <div class="card"><img src="data:image/png;base64,${img}"><div class="title">${title.replace(/</g, '&lt;')}</div></div>
    <div class="from">From avoado.si</div>
  </body></html>`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w + 36, height: 400 }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
})();
