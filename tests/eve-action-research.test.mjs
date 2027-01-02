import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareEveResearch } from '../lib/eve-action-research.ts';

void test('通常会話・翻訳は中国語調査の入口にしない', () => {
  assert.equal(prepareEveResearch('ゲーム広告について教えて'), null);
  assert.equal(prepareEveResearch('中国語に翻訳して'), null);
});

void test('明示的な依頼は既知の話題だけを中国語の検索語へまとめる', () => {
  const prepared = prepareEveResearch('中国語でゲーム広告の収益モデルを調べて');
  assert.deepEqual(prepared?.queries, ['游戏广告 盈利模式']);
  assert.deepEqual(prepared?.sources, []);
  assert.match(prepared?.missing.join('\n') ?? '', /原典URL.*保留/u);
  assert.ok(!(prepared?.queries.join('') ?? '').match(/[ぁ-ゖァ-ヺ]/u));
});

void test('モデル名は中国語の話題と一緒に残し、単独の英語検索語にはしない', () => {
  const prepared = prepareEveResearch('中国語でゲーム広告とGPT-4oの収益モデルを調べて');
  assert.deepEqual(prepared?.queries, ['游戏广告 盈利模式 GPT-4o']);
  assert.equal(prepareEveResearch('中国語でOpenAIについて調べて')?.queries.length, 0);
});

void test('未知の日本語は推測翻訳せず不足として残す', () => {
  const prepared = prepareEveResearch('中国語でゲーム広告と未知の健康サービスを調べて');
  assert.deepEqual(prepared?.queries, ['游戏广告']);
  assert.match(prepared?.missing.join('\n') ?? '', /未知.*健康サービス/u);
  assert.doesNotMatch(prepared?.queries.join(' ') ?? '', /健康|サービス/u);
});

void test('利用者が明示した中国語タイトル付きHTTPS URLだけを出典候補にする', () => {
  const prepared = prepareEveResearch('中国語でゲーム広告を調べて。[游戏广告报告](https://example.com/report)');
  assert.deepEqual(prepared?.sources, [{ url: 'https://example.com/report', title: '游戏广告报告' }]);
  assert.deepEqual(prepared?.missing, []);
  const unlabeled = prepareEveResearch('中国語でゲーム広告を調べて。https://example.com/report');
  assert.deepEqual(unlabeled?.sources, []);
  assert.match(unlabeled?.missing.join('\n') ?? '', /タイトル付きHTTPS出典/u);
  const unsafe = prepareEveResearch('中国語でゲーム広告とGPT-4o@example.comを調べて。[游戏报告](https://example.com/report?token=secret-value)');
  assert.deepEqual(unsafe?.queries, ['游戏广告']);
  assert.deepEqual(unsafe?.sources, []);
  assert.doesNotMatch(JSON.stringify(unsafe), /GPT-4o@example\.com|secret-value/u);
});
