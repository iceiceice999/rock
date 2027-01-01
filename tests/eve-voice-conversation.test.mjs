import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';

void test('live voice sends only final speech, gates Agent starts, reports progress, and ignores late speech after finish', async () => {
  const owner = await intent.ownerScopeFor('eve-voice-conversation-test');
  const saved = new Map();
  const posts = [];
  const spoken = [];
  const sessions = [];
  const reply = 'Eveの音声相談への返答です。';
  const inside = { state: 'off', allowsCloud: () => true, eve: () => { throw Error('cloud mode must not use the local model'); } };
  const webModels = { offer: false, notice: '', waiting: false, providers: [], select: () => undefined, pair() {}, openRouter() {}, stop() {} };
  const ui = screen({
    modules: {
      '@/lib/noah-cloud-contract': cloud,
      '@/lib/owner-intent': intent,
      '@/lib/eve-chat': chatProtocol,
      '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({
        list: async () => [...saved.values()].filter(row => row.owner === owner),
        get: async (who, id) => who === owner ? saved.get(id) : null,
        save: async row => {
          const next = { ...row, revision: row.revision + 1 };
          saved.set(next.id, structuredClone(next));
          return next;
        },
      }) },
      '@/lib/noah-engineering-eve': guidance,
      '@/components/eve-in-browser': { useEveInBrowser: () => inside, EveInBrowserSwitch: () => null },
      '@/components/noah-eve-web-models': { useEveWebModels: () => webModels },
      '@/lib/eve-live-voice': { createEveLiveVoice: options => {
        const session = {
          options,
          async start() { options.onPhase('listening'); },
          stop() {},
          say(text) { spoken.push(text); options.onSpeaking(true); options.onSpeaking(false); },
          hush() { options.onSpeaking(false); },
          setMuted(value) { options.onPhase(value ? 'muted' : 'listening'); },
        };
        sessions.push(session);
        return session;
      } },
      './noah-ready-detail': { default: () => null },
    },
    fetch({ method, url, body }) {
      if (url.startsWith('/api/noah/eve-chat') && method === 'GET') return { body: { ownerScope: owner, available: true } };
      if (url === '/api/noah/eve-chat' && method === 'POST') {
        posts.push(body);
        const plan = body.assist ? {
          name:'会議係', summary:'メモを整理',input:'議事録',outcome:'作業一覧',acceptance:'10行以内',
          steps:[{agentId:null,role:'抽出',output:'担当者'}],
        } : null;
        return { body: { ownerScope: owner, reply, plan, candidates: [] } };
      }
      if (url.startsWith('/api/noah/personal-agents')) return { body: { ownerScope: owner, agents: [] } };
      return { status: 404, body: { ownerScope: owner, error: `unexpected ${method} ${url}` } };
    },
  });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  await page.flush();
  const press = async label => {
    const button = page.find('button').find(node => node.props['aria-label'] === label);
    assert.ok(button, `missing button ${label}`);
    assert.notEqual(button.props.disabled, true, `button ${label} is disabled`);
    button.props.onClick();
    page.render();
    await page.flush();
  };
  const draft = '書きかけの下書きは残す。';
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), draft);
  await press('ボイスモード');
  await page.click('話し始める');
  assert.equal(sessions.length, 1);

  sessions[0].options.onPartial('まだ途中の発言');
  page.render();
  await page.flush();
  assert.match(page.text(), /まだ途中の発言/u);
  assert.deepEqual(posts, [], 'partial speech must not create a cloud turn');

  sessions[0].options.onText('確定した音声の発言');
  page.render();
  await page.flush();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].messages.at(-1).content, '確定した音声の発言');
  assert.equal(posts[0].confirm, false);
  assert.ok(spoken.includes(reply), 'the returned Eve text is read aloud');

  sessions[0].options.onText('エージェントに、会議メモから担当者と期限を整理して');
  page.render();
  await page.flush();
  assert.ok(page.nodes().some(node => node.type === 'section' && node.props['aria-label'] === 'Agentへの依頼を確認'));
  assert.equal(page.find('button', '確認して2件開始').length, 1);
  assert.equal(ui.calls.filter(call => call.method === 'POST' && call.url.includes('/api/noah/cloud-agents')).length, 0);

  sessions[0].options.onText('開始して');
  page.render();
  await page.flush();
  assert.match(page.text(), /確認待ちです。発言は送信していません。/u);
  assert.equal(posts.length, 1, 'spoken approval cannot launch the reviewed Agent request');
  assert.equal(ui.calls.filter(call => call.method === 'POST' && call.url.includes('/api/noah/cloud-agents')).length, 0);

  sessions[0].options.onText('進捗は？');
  page.render();
  await page.flush();
  assert.match(page.text(), /この会話で頼んだ仕事はまだありません。/u);
  assert.equal(spoken.at(-1), 'この会話で頼んだ仕事はまだありません。');

  await press('ボイスモードを終了');
  sessions[0].options.onText('終了後に届いた遅い確定発言');
  page.render();
  await page.flush();
  assert.equal(posts.length, 1, 'a final result from a stopped voice generation is ignored');
  assert.equal(page.find('textarea').find(node => node.props.id === 'eve-question').props.value, draft);
  assert.equal([...saved.values()].at(-1)?.draft, draft, 'the existing composer draft survives the voice turn and finish');

  await press('ボイスモード');
  const addressed = page.find('input').find(node=>node.props.type==='checkbox' && node.props.checked===false);
  assert.ok(addressed);
  addressed.props.onChange({target:{checked:true}});
  page.render();
  await page.flush();
  await page.click('話し始める');
  const say = async text => { sessions.at(-1).options.onText(text); page.render(); await page.flush(); };
  await say('隣の人の会話');
  assert.equal(posts.length,1);
  await say('エヴァ、会議メモを整理するエージェントを作って');
  assert.equal(posts.length,2);
  assert.equal(posts.at(-1).assist,true);
  assert.match(posts.at(-1).messages.at(-1).content,/^会議メモを整理するエージェントを作って[\s\S]*acceptance/u);
  assert.match(page.text(), /確認して作成/u);
  await say('エヴァ、やっぱり期限も入れて');
  assert.equal(posts.at(-1).assist,true);
  assert.match(posts.at(-1).messages.at(-2).content,/会議係/u);
  await say('エヴァ、ところで空はなぜ青いの？');
  assert.equal(posts.at(-1).consult,true);
  assert.match(page.text(), /確認して作成/u);
  assert.equal(ui.calls.filter(c=>c.method==='POST' && c.url.includes('/personal-agents')).length,0);
  await press('ボイスモードを終了');
  assert.equal([...saved.values()].at(-1)?.draft,draft);
});
