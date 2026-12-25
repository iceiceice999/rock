import puppeteer from '@cloudflare/puppeteer';
import { SESSION_MS, authenticate, boundedJson, boundedText, json, preflight, recipes, sealFieldsMatch, validEnvelope, validInput, validSealed, validValues } from './protocol.mjs';
import { openSealed } from './seal.mjs';
import { sealBasisFresh } from '../../lib/noah-identity-seal.ts';
import { permitValid } from '../../lib/noah-identity-permit.ts';

// 内部の試験用の流れ。封（投函口の箱）は受けない（封の欄を持たない。要求に sealed が付いていたら断る）。
const fixture = { id: 'fixture', revision: 1, domains: [], fields: [{ key: 'name', selector: '#name', required: true }], submit: '#start' };
/** 仕事を受ける前に断った印。Noah は、この印がある時だけ「始まっていない」と扱う（封は開いていない）。 */
const rejected = (reason, status = 400) => json({ state: 'rejected', reason }, status);

/**
 * 要求から recipe を選ぶ。封つきの要求は、Worker の設定にある、根拠が 90 日以内の recipe で、
 * Noah の封の欄と版が 1 つも違わない時だけ通す。fixture は封を受けない。
 */
export function routeRequest(body, sealedHeader, recipeList, now = Date.now()) {
  if (!validEnvelope(body)) return { reject: [{ error: 'invalid_request' }, 400] };
  if ((body.sealed !== undefined) !== sealedHeader) return { reject: [{ error: 'invalid_request' }, 400] };
  if (body.sealed !== undefined) {
    if (body.providerId === 'fixture') return { reject: [{ state: 'rejected', reason: 'fixture' }, 400] };
    if (!['register', 'resume'].includes(body.action) || !validSealed(body.sealed)) return { reject: [{ error: 'invalid_request' }, 400] };
  }
  const recipe = body.providerId === 'fixture' ? fixture : recipeList.find(r => r.id === body.providerId);
  if (!recipe || (body.action === 'register' && (body.revision !== recipe.revision || !validValues(recipe, body.values)))) return { reject: [{ error: 'unavailable_provider' }, 400] };
  if (body.sealed !== undefined) {
    if (!sealBasisFresh(recipe.identityBasis, now)) return { reject: [{ state: 'rejected', reason: 'basis' }, 400] };
    if (body.revision !== recipe.revision || !sealFieldsMatch(recipe, body.sealFields)) return { reject: [{ state: 'rejected', reason: 'mismatch' }, 400] };
  }
  return { recipe };
}

const worker = {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/health' && request.method === 'GET') return json({ service: 'noah-registration-browser', version: 1 });
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/v1/session') return json({ error: 'not_found' }, 404);
    try {
      // 読む前に、大きさ・時刻・署名の形を確かめる。封つきの大きさを使えるのは X-Noah-Sealed: 1 の要求だけ。
      const checked = await preflight(request, env.NOAH_BROWSER_KEY);
      if (checked.reject) return json(...checked.reject);
      let raw;
      try { raw = await boundedText(request, checked.limit); } catch { return rejected('size', 413); }
      // 署名は、届いた文字列そのものに対して確かめる。
      if (!await authenticate(env.NOAH_BROWSER_KEY, request, raw)) return json({ error: 'unauthorized' }, 401);
      const routed = routeRequest(JSON.parse(raw), checked.sealed, recipes(env.NOAH_BROWSER_RECIPES));
      if (routed.reject) return json(...routed.reject);
      const body = JSON.parse(raw);
      const session = env.SESSIONS.get(env.SESSIONS.idFromName(`${body.owner}:${body.id}`));
      return session.fetch(new Request('https://session.invalid', { method: 'POST', body: JSON.stringify({ ...body, recipe: routed.recipe }) }));
    } catch { return json({ error: 'unavailable' }, 503); }
  }
};

export default worker;

/** Small initial rollout: reserve at most ten browser minutes per UTC day. No paid upgrade. */
export class BrowserBudget {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const { id, permit } = await request.json();
    // 本人の署名の使い終わりの印（署名 1 つに、この物が 1 つ）。1 回目だけ accepted。
    if (permit !== undefined) return this.ctx.storage.transaction(async tx => {
      if (await tx.get('permit')) return json({ accepted: false }, 409);
      await tx.put('permit', true); return json({ accepted: true });
    });
    const day = new Date().toISOString().slice(0, 10);
    return this.ctx.storage.transaction(async tx => {
      const record = await tx.get('budget') ?? { day, ids: [], last: 0 };
      if (record.day !== day) Object.assign(record, { day, ids: [], last: 0 });
      if (record.ids.includes(id)) return json({ accepted: false }, 409);
      const duration=Math.min(SESSION_MS,600_000-record.ids.length*SESSION_MS);
      if (duration<=0 || Date.now() - record.last < 21_000) return json({ accepted: false }, 429);
      record.ids.push(id); record.last = Date.now(); await tx.put('budget', record);
      return json({ accepted: true,duration });
    });
  }
}

/**
 * ページのホストと、送信の送り先のホスト。ページの中で調べる。送信ボタンの formaction を先に見る。
 * フォームは、ボタンの form（form 属性で別のフォームに結び付いた物も）。封の欄が、そのフォームと違う所にあれば sameForm は false。
 * action が無い・# のフォームと、フォームの無いページ（JavaScript で送る形）は、ページのホストを送り先とする。
 */
export const hostsOf = (page, submit, sealSelectors = []) => page.evaluate(({ selector, seals }) => {
  const button = document.querySelector(selector);
  const form = button && 'form' in button ? button.form : null;
  const target = (raw, base) => { if (raw === null || raw.trim() === '' || raw.trim().startsWith('#')) return location.hostname; try { return new URL(raw, base).hostname; } catch { return ''; } };
  let action = location.hostname;
  if (button instanceof HTMLElement && button.hasAttribute('formaction')) action = target(button.getAttribute('formaction'), location.href);
  else if (form) action = target(form.getAttribute('action'), location.href);
  const sameForm = seals.every(s => { const element = document.querySelector(s); return Boolean(element) && 'form' in element && element.form === form; });
  return { page: location.hostname, action, sameForm };
}, { selector: submit, seals: sealSelectors }).catch(() => ({ page: '', action: '', sameForm: false }));
/**
 * 送る前のフォームの確かめ（register と「続ける」の両方で同じ）。設定したセレクターに合う、見えている欄が 1 つずつか。
 * 未対応の必須の欄・設定の外の入力済みの欄が無いか。afterPerson（本人の工程の後）は、設定の封でない欄に本人が入れた値を認める。
 */
const inspectForm = (page, recipe, { values, sealParts, afterPerson }) => page.evaluate(({ fields, submit }) => {
  const button = document.querySelector(submit);
  if (!(button instanceof HTMLElement) || button.hasAttribute('disabled') || !button.getClientRects().length) return { safe: false, keys: [] };
  const root = button.closest('form') ?? document;
  const mapped = new Set(); const keys = [];
  for (const field of fields) {
    const matches = [...document.querySelectorAll(field.selector)];
    if (!matches.length && !field.required && !field.hasValue) continue;
    if (matches.length !== 1) return { safe: false, keys: [] };
    const element = matches[0];
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || !root.contains(element) || element.disabled || element.readOnly || !element.getClientRects().length || element.type === 'hidden' || element.type === 'file' || element.type === 'password' && (field.seal || (!field.hasValue && !field.keep))) return { safe: false, keys: [] };
    if (field.hasValue || field.keep) mapped.add(element);
    if (field.hasValue) keys.push(field.key);
  }
  for (const element of root.querySelectorAll('input, textarea, select')) {
    if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) { if (element.required) return { safe: false, keys: [] }; continue; }
    if (element instanceof HTMLInputElement && ['hidden', 'submit', 'button'].includes(element.type)) continue;
    if (!mapped.has(element) && (element.required || element.value?.trim())) return { safe: false, keys: [] };
  }
  return { safe: true, keys };
}, { fields: recipe.fields.map(field => ({ key: field.key, selector: field.selector, required: Boolean(field.required), seal: field.seal,
  hasValue: field.seal ? Boolean(sealParts) && Boolean(sealParts[field.seal]) : Boolean(values) && typeof values[field.key] === 'string' && Boolean(values[field.key].trim()),
  keep: Boolean(afterPerson) && !field.seal })), submit: recipe.submit }).catch(() => ({ safe: false, keys: [] }));
/** 封の欄を空にする（できなくてもよい。どの道でも、この後ブラウザを閉じる）。 */
const clearSealFields = (page, selectors) => page.evaluate(list => {
  for (const selector of list) { const element = document.querySelector(selector); if (element instanceof HTMLInputElement && element.type !== 'file') element.value = ''; }
}, selectors).catch(() => {});

export class RegistrationSession {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.chain = Promise.resolve(); }
  fetch(request) {
    // Serialize network work as well as storage writes: duplicate taps cannot race a form submit.
    const run = this.chain.then(() => this.handle(request)); this.chain = run.catch(() => {}); return run;
  }
  async connect(record) {
    const browser = await puppeteer.connect(this.env.BROWSER, record.session);
    const pages = await browser.pages(); const page = pages[0];
    if (!page) { await browser.disconnect(); throw Error('missing_page'); }
    // connect() currently resets to 800×600 even when defaultViewport is supplied.
    await page.setViewport({ width: 390, height: 640, deviceScaleFactor: 1 });
    for (const other of pages) if (other !== page) await other.close();
    return { browser, page };
  }
  async close(record) {
    if (!record?.session) return;
    try { const browser = await puppeteer.connect(this.env.BROWSER, record.session); await browser.close(); } catch { /* expiry also closes the remote browser */ }
  }
  async alarm() {
    const record = await this.ctx.storage.get('record'); await this.close(record);
    if (record) await this.ctx.storage.put('record', { ...record, session: null, state: 'unknown' });
  }
  /** 発行された鍵を、決まった本人照会の入口で確かめる。確かめられない時は null。 */
  async verifiedCredential(page, recipe) {
    if (!recipe.credentialSelector || !recipe.verifyUrl) return null;
    const credential = await page.$eval(recipe.credentialSelector, element => 'value' in element ? element.value : element.textContent).catch(() => null);
    if (typeof credential !== 'string' || !credential || credential.length > 2048 || /\s/.test(credential) || Array.from(credential).some(c => c.charCodeAt(0) < 32)) return null;
    const response = await fetch(recipe.verifyUrl, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${credential}` } });
    if (!response.ok) { await response.body?.cancel(); return null; }
    const verified = await boundedJson(response, 16_384), externalId = verified[recipe.identityField];
    if (typeof externalId !== 'string' || !externalId || externalId.length > 160) return null;
    return { credential, externalId };
  }
  /** 署名を 1 回だけ使う。used: もう使った。down: 印を付ける所が止まっている（開けずに待つ）。 */
  async usePermit(permit) {
    try {
      const response = await this.env.BUDGET.get(this.env.BUDGET.idFromName(`permit:${permit.nonce}`)).fetch(new Request('https://budget.invalid', { method: 'POST', body: JSON.stringify({ permit: true }) }));
      return response.ok && (await response.json()).accepted === true ? 'ok' : response.status === 409 ? 'used' : 'down';
    } catch { return 'down'; }
  }
  /** 封でない欄だけを入れて、送信はしない。本人に、入力の済んだ画面を渡すため。入らない欄は、そのまま本人に任せる。 */
  async fillPlain(page, recipe, values) {
    for (const field of values ? recipe.fields.filter(f => !f.seal && typeof values[f.key] === 'string' && values[f.key].trim()) : []) {
      await page.$eval(field.selector, (element, value) => {
        if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) throw Error('field');
        Object.getOwnPropertyDescriptor(element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
      }, values[field.key]);
    }
  }
  /**
   * 封を開けて入れる「最後の一続き」。①ホストの確かめ → ②本人の署名を確かめて開ける → ③入れて確かめる → ④送信 → ⑤結果を待つ → ⑥閉じる。
   * 開けた後（③から⑥）は needs_user へ戻さない。封の値を入れた session は、この時から画面の写真も入力も返さない。
   * values が在る時（register）は、封でない欄も、ここで一緒に入れる。
   */
  async sealAndSubmit({ page, browser, record, input, recipe, values }) {
    // sealEntered: 封の値を 1 つでもページに入れたか（値は無い）。ended: ブラウザの session が終わったか。
    const present = () => ({ id: input.id, state: record.state, expiresAt: record.expiresAt, sequence: record.sequence ?? 0, requiresReview: Boolean(record.requiresReview), sealEntered: Boolean(record.sealed), ended: !record.session });
    const offered = input.sealed; input.sealed = undefined;
    const sealFields = recipe.fields.filter(field => field.seal && offered.parts[field.seal]);
    const selectors = sealFields.map(field => field.selector);
    const finish = async (state, seal, reason, extra = {}) => {
      if (record.sealed) await clearSealFields(page, selectors);
      await browser.close().catch(() => {});
      record.session = null; record.state = state; record.sealPending = false; if (reason) record.reason = reason;
      await this.ctx.storage.put('record', record); await this.ctx.storage.deleteAlarm();
      return json({ ...present(), seal, ...(reason ? { reason } : {}), ...extra });
    };
    const hostsAllowed = async () => { const hosts = await hostsOf(page, recipe.submit, selectors); return hosts.sameForm && recipe.domains.includes(hosts.page) && recipe.domains.includes(hosts.action) && recipe.domains.includes(new URL(page.url()).hostname); };
    // ① 開ける前に、ページとフォームの送り先が、recipe のホストか。封の欄が、送信ボタンと同じフォームにあるか。
    if (!await hostsAllowed()) return finish('failed', 'host', 'host');
    // 本人の工程の後（「続ける」）は、最初と同じフォームの確かめを、もう 1 回行う。落ちたら、開けずに閉じる。
    if (!values && !(await inspectForm(page, recipe, { values: null, sealParts: offered.parts, afterPerson: true })).safe) return finish('failed', 'form', 'form');
    // 封を使わずに、本人へ画面を渡す（封の欄は空。封でない欄は入れておく）。
    const handBack = async (seal, wait = false) => {
      await this.fillPlain(page, recipe, values).catch(() => {});
      record.sealPending = wait; record.requiresReview = true; record.state = 'needs_user';
      await this.ctx.storage.put('record', record);
      return json({ ...present(), seal });
    };
    // ② 本人の署名: 別の本人・別の登録先・別のアカウント・期限切れは、開けない。1 つの署名は 1 回だけ。印を付ける所が止まっている時は、開けずに待つ。
    const scope = { ownerScope: offered.ownerScope, sealId: offered.envelope.sealId, destination: recipe.id, revision: recipe.revision, ...(values ? { values } : { job: input.id }) };
    if (!await permitValid(offered.envelope, scope, offered.permit, Date.now())) return handBack('permit');
    const used = await this.usePermit(offered.permit);
    if (used !== 'ok') return used === 'down' ? handBack('pending', true) : handBack('permit');
    let unsealed = await openSealed(this.env, offered);
    // 開けられない・検査に落ちた。何も入れていない。
    if (!unsealed) return handBack('rejected');
    try {
      // ここから先、この session は画面の写真も入力も返さない。値を入れる前に、印を残す（値は残さない）。
      record.sealed = true; record.sealPending = false; await this.ctx.storage.put('record', record);
      let filled = true;
      try {
        await this.fillPlain(page, recipe, values);
        // ③ 番号は文字の入力と同じ。画像を求める欄（type=file）には、何も入れない。
        for (const field of sealFields) {
          await page.$eval(field.selector, (element, text) => {
            if (!(element instanceof HTMLInputElement) || element.type === 'file') throw Error('field');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, text);
            element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
          }, unsealed.number);
        }
        const checks = [
          ...(values ? recipe.fields.filter(f => !f.seal && typeof values[f.key] === 'string' && values[f.key].trim()).map(f => ({ selector: f.selector, value: values[f.key] })) : []),
          ...sealFields.map(field => ({ selector: field.selector, value: unsealed.number })),
        ];
        filled = await page.evaluate(list => list.every(check => {
          const element = document.querySelector(check.selector);
          return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.value === check.value;
        }), checks) === true;
      } catch { filled = false; }
      if (!filled) return finish('failed', 'cleared', 'fill');
      // ④ 送信の直前に、もう 1 回ホストを確かめる。
      if (!await hostsAllowed()) return finish('failed', 'host', 'host');
      const moved = await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15_000 }).then(() => true, () => false),
        page.click(recipe.submit),
      ]).then(([value]) => value, () => false);
      // ⑤ ページが移った（recipe のホストの中で）か、設定の「できた」の印が出た時だけ、送れたとする。
      let done = moved && recipe.domains.includes(new URL(page.url()).hostname);
      if (!done && recipe.doneSelector) done = Boolean(await page.$(recipe.doneSelector).catch(() => null));
      if (!done) return finish('failed', 'after_submit', 'after_submit');
      const verified = await this.verifiedCredential(page, recipe).catch(() => null);
      // ⑥ 閉じる。送れた後の確かめ（鍵）は、Noah だけが受け取る。
      return finish('completed', 'filled', undefined, verified ? { verified } : {});
    } catch {
      return finish('failed', 'after_submit', 'after_submit');
    } finally {
      unsealed = null;
    }
  }
  async handle(request) {
    const input = await request.json(); const { recipe } = input;
    let record = await this.ctx.storage.get('record'); let browser;
    const present = () => ({ id: input.id, state: record.state, expiresAt: record.expiresAt, sequence: record.sequence ?? 0, requiresReview: Boolean(record.requiresReview), sealEntered: Boolean(record.sealed), ended: !record.session });
    try {
      if (record && (record.providerId !== input.providerId || record.revision !== recipe.revision || record.owner !== input.owner)) return json({ error: 'session_mismatch' }, 409);
      if (input.action === 'register') {
        if (record) return json({ ...present(), ...(input.sealed !== undefined ? { seal: 'withheld' } : {}) });
        const permit = await this.env.BUDGET.get(this.env.BUDGET.idFromName('global')).fetch(new Request('https://budget.invalid', { method: 'POST', body: JSON.stringify({ id: `${input.owner}:${input.id}` }) }));
        if (!permit.ok) return rejected('busy', 429);
        const {duration}=await permit.json();
        // Persist the claim before launch. A lost response never causes another submission.
        record = { id: input.id, owner: input.owner, providerId: recipe.id, revision: recipe.revision, state: 'unknown', sequence: 0, expiresAt: Date.now() + duration, session: null };
        await this.ctx.storage.put('record', record); await this.ctx.storage.setAlarm(record.expiresAt);
        browser = await puppeteer.launch(this.env.BROWSER, { keep_alive: duration, guardrails: { allowedDomains: recipe.domains } });
        const page = await browser.newPage(); await page.setViewport({ width: 390, height: 640, deviceScaleFactor: 1 });
        for (const other of await browser.pages()) if (other !== page) await other.close();
        record.session = browser.sessionId();
        await this.ctx.storage.put('record', record);
        if (recipe.id === 'fixture') await page.setContent('<!doctype html><meta name="viewport" content="width=device-width"><style>body{font:18px sans-serif;padding:24px;color:#222}input,button{font:inherit;padding:12px;margin:12px 0;max-width:280px}button{background:#6f42c1;color:white;border:0;border-radius:10px}</style><h1>Noah 登録テスト</h1><p>外部サービスには登録しません。</p><input id="name" aria-label="名前"><button id="start" onclick="this.hidden=true;document.getElementById(\'confirm\').hidden=false">登録を進める</button><button id="confirm" hidden onclick="this.textContent=\'確認しました\';this.dataset.done=\'yes\'">本人確認を完了</button>');
        else await page.goto(recipe.startUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 });
        const sealOffered = input.sealed !== undefined;
        // Inspect the live form first. A changed registration page must not receive a guessed value or an automatic submit.
        const form = await inspectForm(page, recipe, { values: input.values, sealParts: sealOffered ? input.sealed.parts : null, afterPerson: false });
        if (sealOffered) {
          // 封つき: フォームが 1 回で済む形なら、その場で最後の一続きを行う。人の工程が要る形なら、封の欄を空のまま本人に画面を渡し、
          // 本人が「続ける」を押した時（resume。Noah がもう 1 回、封をしたまま送る）に、最後の一続きを行う。
          if (form.safe) { const reply = await this.sealAndSubmit({ page, browser, record, input, recipe, values: input.values }); if (!record.session) browser = null; return reply; }
          input.sealed = undefined;
          record.sealPending = true; record.requiresReview = true; record.state = 'needs_user'; await this.ctx.storage.put('record', record);
          return json({ ...present(), seal: 'pending' });
        }
        let filled = false;
        if (form.safe) {
          try {
            for (const field of recipe.fields) {
              if (!form.keys.includes(field.key)) continue;
              await page.$eval(field.selector, (element, value) => {
                if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) throw Error('field');
                Object.getOwnPropertyDescriptor(element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value').set.call(element, value);
                element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
              }, input.values[field.key]);
            }
            filled = await page.evaluate(fields => fields.every(field => {
              const element = document.querySelector(field.selector);
              return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.value === field.value;
            }), recipe.fields.filter(field => form.keys.includes(field.key)).map(field => ({ selector: field.selector, value: input.values[field.key] })));
          } catch { /* A changed field is handed to the owner without submitting. */ }
          if (filled) await page.click(recipe.submit);
        }
        record.requiresReview = !form.safe || !filled;
        record.state = 'needs_user'; await this.ctx.storage.put('record', record);
        return json(present());
      }
      if (!record) return json({ error: 'not_found' }, 404);
      if (record.expiresAt <= Date.now()) { await this.close(record); record.state = 'unknown'; record.session = null; await this.ctx.storage.put('record', record); return json(present(), 410); }
      if (input.action === 'cancel') { await this.close(record); if(record.state!=='completed')record.state = 'failed'; record.session = null; await this.ctx.storage.put('record', record); await this.ctx.storage.deleteAlarm(); return json(present()); }
      if (input.action === 'status') return json({ ...present(), ...(record.reason ? { reason: record.reason } : {}) });
      // 封の値を入れた session は、画面の写真も入力も返さない（状態だけ）。
      if (record.sealed && input.action === 'frame') return json(present());
      if (record.sealed && input.action === 'input') return json({ error: 'sealed' }, 409);
      if (input.action === 'resume' && input.sealed !== undefined && (!record.sealPending || record.sealed)) { input.sealed = undefined; return json({ ...present(), seal: 'withheld' }); }
      if (record.state !== 'needs_user' || !record.session) return json(present(), 409);
      const attached = await this.connect(record); browser = attached.browser; const page = attached.page;
      if (recipe.id !== 'fixture' && !recipe.domains.includes(new URL(page.url()).hostname)) throw Error('unexpected_origin');
      if (input.action === 'input') {
        if (!validInput(input.input)) return json({ error: 'invalid_input' }, 400);
        if (input.input.sequence !== record.sequence + 1) return json(present(), 409);
        record.sequence++; await this.ctx.storage.put('record', record);
        const control = input.input;
        if (control.kind === 'click') await page.mouse.click(control.x, control.y);
        if (control.kind === 'text') await page.keyboard.sendCharacter(control.text);
        if (control.kind === 'key') await page.keyboard.press(control.key);
        if (control.kind === 'scroll') await page.mouse.wheel({ deltaY: control.delta });
        return json(present());
      }
      if (input.action === 'frame') return json({ ...present(), image: await page.screenshot({ type: 'jpeg', quality: 60, encoding: 'base64' }), width: 390, height: 640 });
      if (input.action === 'resume') {
        // 本人が人の工程を終えて「続ける」を押した。封はここで初めて開け、最後の一続きを行う。
        if (input.sealed !== undefined) { const reply = await this.sealAndSubmit({ page, browser, record, input, recipe, values: null }); if (!record.session) browser = null; return reply; }
        if (recipe.id === 'fixture') {
          if (!await page.$('#confirm[data-done="yes"]')) return json(present());
          record.state = 'completed'; await browser.close(); browser = null; record.session = null;
          await this.ctx.storage.put('record', record); await this.ctx.storage.deleteAlarm(); return json({ ...present(), fixture: true });
        }
        const verified = await this.verifiedCredential(page, recipe);
        if (!verified) return json(present());
        // Only the authenticated Noah server receives this. Persist encrypted there before cancelling.
        return json({ ...present(), verified });
      }
      return json({ error: 'invalid_action' }, 400);
    } catch {
      // 封の値を入れた後の失敗は、どの道でも、最後はブラウザを閉じる（画面を渡さない）。
      if (record?.sealed && record.session) { await this.close(record); record.session = null; record.state = 'failed'; record.reason = 'after_submit'; await this.ctx.storage.put('record', record).catch(() => {}); }
      return json({ id: input.id, state: 'unknown' }, 503);
    }
    finally { if (browser) await browser.disconnect().catch(() => {}); }
  }
}
