import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as limits from '../lib/noah-limits.ts';
import * as fee from '../lib/noah-fee-text.ts';
import * as steps from '../lib/noah-help-content.ts';
import { noahPageRedirect, noahRedirectURL } from '../services/sky-web/noah-page-routes.mjs';

await test('選んだ案内だけを学ぶの中で開き、共有された節へ移動し、閉じられる', () => {
  const moved = [];
  const target = id => ({ scrollIntoView: () => moved.push(id), focus() {} });
  const bot = target('bot');
  const ui = screen({
    hostElement: () => ({ ...target('panel'), contains: node => node === bot }),
    document: { getElementById: id => id === 'bot' ? bot : null },
    modules: {
      '@/app/noah/learn/help': { default: () => 'help' },
      '@/app/princeton/guide': { default: () => 'princeton' },
      '@/app/noah/terms/compute-sharing/terms-document': { ComputeSharingTermsDocument: () => 'compute-sharing' },
      './noah-store-guide': { default: ({ id, embedded }) => embedded ? id : 'standalone' },
    },
  });
  for (const guide of ['help', 'princeton', 'compute-sharing', 'agent-gif', 'claude-mcp']) {
    ui.location().hash = guide === 'help' ? '#bot' : '';
    const panel = ui.mount('components/noah-learn-guide.tsx', { guide });
    assert.equal(panel.find('section')[0].props['data-learn-guide'], guide);
    assert.equal(panel.find('a', '閉じる')[0].props.href, '/noah/learn');
    assert.ok(panel.text().endsWith(guide));
  }
  assert.deepEqual(moved, ['bot', 'panel', 'panel', 'panel', 'panel']);
  assert.equal(ui.mount('components/noah-learn-guide.tsx', { guide: 'other' }).text(), '');
});

await test('学ぶの中の使い方は窓口、制限、公開集計、学生用の案内への入口を保つ', () => {
  const ui = screen({ modules: {
    './workspace-shell': { default: () => 'standalone' },
    '@/lib/use-sky-service-status': { useSkyServiceStatus: () => null },
    '@/lib/noah-limits': limits, '@/lib/noah-fee-text': fee, './noah-howto-card': steps,
  } });
  const help = ui.mount('components/sky-service-help.tsx', { embedded: true });
  assert.equal(help.find('main').length, 0);
  assert.equal(help.find('h1').length, 0);
  for (const id of ['bot', 'bot-en', 'limits']) {
    const source = new URL('https://avoado.si/noah/help?lang=en#' + id);
    const target = noahRedirectURL(source, noahPageRedirect(source.pathname));
    assert.equal(target.pathname, '/noah/learn');
    assert.equal(target.searchParams.get('guide'), 'help');
    assert.equal(target.searchParams.get('lang'), 'en');
    assert.equal(target.hash, '#' + id);
    assert.ok(help.find('section').some(node => node.props.id === id && !node.props.hidden));
  }
  assert.equal(help.find('a', 'Agentの種類と利用')[0].props.href, '/noah?stats=1');
  assert.equal(help.find('a', 'Princeton')[0].props.href, '/noah/learn?guide=princeton');
});

// task 129 の D7 の続き: 本番の avoado.si の /noah/help（2026-11-27、スマホ幅）で、文の外に 1 つで置いたリンク
// 「マーケットへ戻る」（120×19px）と「Mac用Noahと導入手順を見る」（203×19px）が小さかった（scripts/noah-public-walk.mjs で測った）。
// 押す所は 44px 以上にする。文の中（p・li）のリンクは、文の行の高さのままでよい（歩きの道具も数えない）。
await test('/noah/help の、文の外に置いたリンクは、高さ 44px 以上', () => {
  const css = readFileSync(new URL('../components/sky-service-help.module.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /^([^{}]*)\{([^}]*)\}/gm;
  const found = [...css.matchAll(rule)].find(([, selectors]) => {
    const list = selectors.split(',').map((one) => one.trim());
    return list.includes('.page > a') && list.includes('.page section > a');
  });
  assert.ok(found, '.page > a と .page section > a の規則がある');
  const height = /min-height:\s*(\d+)px/.exec(found[2]);
  assert.ok(height && Number(height[1]) >= 44, `min-height ${height?.[1]}px`);
  assert.match(found[2], /display:\s*inline-flex/, 'インラインのまま、高さを持つ');

  const page = readFileSync(new URL('../components/sky-service-help.tsx', import.meta.url), 'utf8');
  // 戻るリンクの言葉は「ホームへ戻る」（spec-250 の決めた事 6。前は「マーケットへ戻る」）。
  assert.match(page, /<article className=\{styles\.page\}>\s*<Link href="\/noah\/marketplace">\{t\('ホームへ戻る'\)\}<\/Link>/, '「ホームへ戻る」は翻訳済みの .page 直下リンク');
  const marketLabel = 'ホームへ戻る';
  assert.equal(NOAH_MESSAGES[marketLabel]?.length, 5, '「ホームへ戻る」は6言語の辞書にある');
  assert.equal(noahTranslate('ja', marketLabel), marketLabel);
  for (const locale of NOAH_LOCALES.filter((code) => code !== 'ja')) {
    assert.notEqual(noahTranslate(locale, marketLabel), marketLabel, `${locale}: 「ホームへ戻る」`);
  }
  assert.match(page, /<section aria-labelledby="noah-help-mac">.*<\/p><Link href="\/noah\/devices#mac">/, '「Mac用Noahと導入手順を見る」は section の直下');
});
