import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { eveNeedSentText } from '../lib/eve-need-offer.ts';

void test('作る処理が閉じている間は、作ると言わず、Eve の画面へ案内する（R-eve-need-resolution-02）', async () => {
  assert.match(eveNeedSentText('manual'), /まだ自動では作れません/u);
  assert.doesNotMatch(eveNeedSentText('manual'), /試運転まで作り/u);
  assert.match(eveNeedSentText('building'), /使い始める前に確認/u);
  const panel = await readFile(new URL('../components/noah-need-panel.tsx', import.meta.url), 'utf8');
  // サーバーが「作る処理が開いている」と返した時だけ、作ると言う。
  assert.match(panel, /data\.builder === true \? 'building' : 'manual'/u);
  assert.match(panel, /sent\?\.mode === 'manual' && <Link[^>]+noahSearchEveHref\(locale\)/u);
});
