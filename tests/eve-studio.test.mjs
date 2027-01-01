import test from 'node:test';
import assert from 'node:assert/strict';

import {
  cutScript,
  frameAt,
  handoffBlock,
  newStory,
  postingText,
  restoreStory,
} from '../lib/eve-studio.ts';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

void test('cutScript expands a script without discarding imported art or timing', () => {
  const story = newStory();
  story.panels[1].image = jpeg;
  story.panels[1].seconds = 5;

  const panels = cutScript(
    story.panels,
    '  一行目  \n\n 二行目\n三行目\n四行目\n五行目 ',
  );

  assert.equal(panels.length, 5);
  assert.deepEqual(
    panels.map(panel => panel.line),
    ['一行目', '二行目', '三行目', '四行目', '五行目'],
  );
  assert.equal(panels[1].image, jpeg);
  assert.equal(panels[1].seconds, 5);
  assert.equal(panels[4].scene, 'city');
  assert.equal(panels[4].shot, 0);
});

void test('cutScript rejects empty, overlong, and over-limit scripts', () => {
  const panels = newStory().panels;

  assert.throws(() => cutScript(panels, ' \n '));
  assert.throws(() => cutScript(
    panels,
    Array.from({ length: 9 }, (_, index) => String(index)).join('\n'),
  ));
  assert.throws(() => cutScript(panels, 'x'.repeat(61)));
});

void test('restoreStory allowlists project data and discards unknown URLs and confirmations', () => {
  const restored = restoreStory(JSON.stringify({
    version: 1,
    title: '保存作品',
    format: 'comic',
    destination: 'fanza',
    origin: 'ai',
    checked: true,
    url: 'https://evil.example/upload',
    panels: [{
      scene: 'room',
      shot: 2,
      line: '台詞',
      seconds: 4,
      image: jpeg,
      html: '<script>alert(1)</script>',
      url: 'https://evil.example/panel',
    }],
  }));

  assert.deepEqual(restored, {
    title: '保存作品',
    format: 'comic',
    destination: 'fanza',
    origin: 'unknown',
    panels: [{ scene: 'room', shot: 2, line: '台詞', seconds: 4, image: jpeg }],
  });
  assert.equal('url' in restored, false);
  assert.equal('checked' in restored, false);
  assert.equal('html' in restored.panels[0], false);
  assert.equal('url' in restored.panels[0], false);
});

void test('restoreStory rejects unknown input and external image URLs', () => {
  assert.throws(() => restoreStory(JSON.stringify({
    version: 1,
    title: 'x',
    format: 'comic',
    destination: 'unknown-provider',
    panels: [{ scene: 'city', shot: 0, line: 'x', seconds: 3 }],
  })));

  assert.throws(() => restoreStory(JSON.stringify({
    version: 1,
    title: 'x',
    format: 'comic',
    destination: 'fanza',
    panels: [{
      scene: 'city',
      shot: 0,
      line: 'x',
      seconds: 3,
      image: 'https://evil.example/a.jpg',
    }],
  })));
});

void test('handoffBlock guards prohibited destinations, origins, and video formats', () => {
  const base = newStory();

  assert.match(
    handoffBlock({ ...base, destination: 'local', origin: 'human' }, true, 'png'),
    /投稿先が決まったら/,
  );
  assert.match(
    handoffBlock({ ...base, destination: 'fanza', origin: 'unknown' }, true, 'png'),
    /AIの利用状況/,
  );
  assert.match(
    handoffBlock({ ...base, destination: 'fantia', origin: 'mixed' }, true, 'png'),
    /AIを利用できません/,
  );
  assert.match(
    handoffBlock({ ...base, destination: 'fantia', origin: 'human', format: 'film' }, true, 'webm'),
    /MP4/,
  );
  assert.match(
    handoffBlock({ ...base, destination: 'fantia', origin: 'human' }, false, 'png'),
    /条件を確認/,
  );
  assert.equal(
    handoffBlock({ ...base, destination: 'fantia', origin: 'human', title: '題名' }, true, 'png'),
    '',
  );
});

void test('postingText is a neutral unsent export memo, not a provider action', () => {
  const story = { ...newStory(), title: '夜の話', destination: 'fanza', origin: 'human' };
  const text = postingText(story, '紹介文', true, 'png');

  assert.match(text, /^FANZA同人 投稿用メモ（未送信）/);
  assert.match(text, /作品本体へのAI利用（自己申告） AI利用なし/);
  assert.match(text, /作品ファイルだけを公式画面で登録してください/);
  assert.match(text, /https:\/\/support\.fanza\.jp\/doujin\/article\/48426/);
  assert.doesNotMatch(text, /fetch\(|POST|Authorization|token|password/i);
  assert.throws(() => postingText({ ...story, destination: 'local' }, 'x', true, 'png'));
});

void test('frameAt selects exact video segments and clamps after the final panel', () => {
  const panels = [
    { scene: 'city', shot: 0, line: 'a', seconds: 2 },
    { scene: 'room', shot: 1, line: 'b', seconds: 4 },
    { scene: 'sea', shot: 2, line: 'c', seconds: 3 },
  ];

  assert.deepEqual(frameAt(panels, -1), { index: 0, progress: 0 });
  assert.deepEqual(frameAt(panels, 0), { index: 0, progress: 0 });
  assert.deepEqual(frameAt(panels, 1), { index: 0, progress: 0.5 });
  assert.deepEqual(frameAt(panels, 2), { index: 1, progress: 0 });
  const nearEnd = frameAt(panels, 5.999);
  assert.equal(nearEnd.index, 1);
  assert.ok(Math.abs(nearEnd.progress - 0.99975) < 1e-12);
  assert.deepEqual(frameAt(panels, 6), { index: 2, progress: 0 });
  assert.deepEqual(frameAt(panels, 9), { index: 2, progress: 1 });
  assert.deepEqual(frameAt(panels, 100), { index: 2, progress: 1 });
});
