import puppeteer from '@cloudflare/puppeteer';
import { SESSION_MS, authenticate, boundedJson, boundedText, json, preflight, recipes, sealFieldsMatch, validEnvelope, validInput, validSealed, validValues } from './protocol.mjs';
import { SealSignsDown, openSealed, sealSigned } from './seal.mjs';
import { sealBasisFresh } from '../../lib/noah-identity-seal.ts';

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
      // 読む前に、大きさ・時刻・署名の形を確かめる。大きい方の上限を使えるのは X-Noah-Sealed: 1 の要求だけ。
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
    const { id } = await request.json(), day = new Date().toISOString().slice(0, 10);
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
 * 使った署名の記録（W-noah-registration-agent-10）。署名 1 つに、この Durable Object が 1 つ。残すのは「使った」の印だけ。
 * 初めての 1 回だけ 200、2 回目からは 409、期限が過ぎた物は 410。印は、期限が過ぎた後に消す（その後は、期限で断る）。
 */
export class SealSigns {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const { expiresAt } = await request.json();
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return json({ spent: false }, 410);
    const first = await this.ctx.storage.transaction(async tx => { if (await tx.get('spent')) return false; await tx.put('spent', true); return true; });
    if (first) await this.ctx.storage.setAlarm(expiresAt + 60_000);
    return json({ spent: first }, first ? 200 : 409);
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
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
 * 未対応の必須の欄・設定の外の入力済みの欄が無いか。画像や書類を選ぶ欄（type=file）には、何も入れない（設定にあっても、本人へ画面を渡す）。afterPerson（本人の工程の後）は、設定の封でない欄に本人が入れた値と、本人が選んだ書類を認める。
 * keys は入れてよい欄。safe でないのに keys が在るのは、本人が入れる欄（封を渡さない番号・画像）だけが残った時。その時は、ほかの欄を入れて、送らずに本人へ渡す。
 */
const inspectForm = (page, recipe, { values, sealed, afterPerson }) => page.evaluate(({ fields, submit, afterPerson }) => {
  const button = document.querySelector(submit);
  if (!(button instanceof HTMLElement) || button.hasAttribute('disabled') || !button.getClientRects().length) return { safe: false, keys: [] };
  const root = button.closest('form') ?? document;
  const mapped = new Set(); const keys = []; let person = false;
  for (const field of fields) {
    const matches = [...document.querySelectorAll(field.selector)];
    if (!matches.length && !field.required && !field.hasValue) continue;
    if (matches.length !== 1) return { safe: false, keys: [] };
    const element = matches[0];
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || !root.contains(element) || element.disabled || element.readOnly || !element.getClientRects().length || element.type === 'hidden' || element.type === 'password' && (field.seal || (!field.hasValue && !field.keep))) return { safe: false, keys: [] };
    if (element.type === 'file') { person = true; continue; }
    if (field.seal && !field.hasValue) { if (element.value?.trim()) return { safe: false, keys: [] }; if (field.required || element.required) person = true; mapped.add(element); continue; }
    if (field.hasValue || field.keep) mapped.add(element);
    if (field.hasValue) keys.push(field.key);
  }
  for (const element of root.querySelectorAll('input, textarea, select')) {
    if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) { if (element.required) return { safe: false, keys: [] }; continue; }
    if (element instanceof HTMLInputElement && ['hidden', 'submit', 'button'].includes(element.type)) continue;
    if (element instanceof HTMLInputElement && element.type === 'file') { if (element.required && !(afterPerson && element.files?.length)) person = true; continue; }
    if (!mapped.has(element) && (element.required || element.value?.trim())) return { safe: false, keys: [] };
  }
  return { safe: !person, keys };
}, { fields: recipe.fields.map(field => ({ key: field.key, selector: field.selector, required: Boolean(field.required), seal: field.seal,
  hasValue: field.seal ? sealed : Boolean(values) && typeof values[field.key] === 'string' && Boolean(values[field.key].trim()),
  keep: Boolean(afterPerson) && !field.seal })), submit: recipe.submit, afterPerson: Boolean(afterPerson) }).catch(() => ({ safe: false, keys: [] }));
/** 封でない欄に値を入れる。 */
async function fillFields(page, entries) {
  for (const { selector, value } of entries) await page.$eval(selector, (element, text) => {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) throw Error('field');
    Object.getOwnPropertyDescriptor(element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value').set.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}
const fieldsHold = async (page, entries) => await page.evaluate(list => list.every(field => {
  const element = document.querySelector(field.selector);
  return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.value === field.value;
}), entries) === true;
const entriesOf = (recipe, values, keys) => recipe.fields.filter(f => !f.seal && (!keys || keys.includes(f.key)) && typeof values[f.key] === 'string' && values[f.key].trim()).map(f => ({ selector: f.selector, value: values[f.key] }));
/** 封つきの画面を本人に渡す時、このページに印を付ける。ページが読み直された（別のアカウントで入り直したかもしれない）ら、印は消える。 */
const markPage = (page, mark) => page.evaluate(({ pageMark }) => { globalThis.noahPageMark = pageMark; return true; }, { pageMark: mark }).catch(() => false);
/** 本人の工程の後に、封でない欄に入っている値を読む。本人に渡した時と同じページでなければ null（どのアカウントの画面か、確かめられない）。 */
const readPage = (page, recipe, mark) => page.evaluate(({ readFields, pageMark }) => {
  if (!pageMark || globalThis.noahPageMark !== pageMark) return null;
  const found = {};
  for (const field of readFields) { const element = document.querySelector(field.selector); if (element && typeof element.value === 'string') found[field.key] = element.value; }
  return found;
}, { readFields: recipe.fields.filter(f => !f.seal).map(f => ({ key: f.key, selector: f.selector })), pageMark: mark }).catch(() => null);
/** 封の欄を空にする（できなくてもよい。どの道でも、この後ブラウザを閉じる）。 */
const clearSealFields = (page, selectors) => page.evaluate(list => {
  for (const selector of list) { const element = document.querySelector(selector); if (!(element instanceof HTMLInputElement)) continue; element.value = ''; }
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
    if (record) delete record.sealSign;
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
  /**
   * 封を開けて入れる「最後の一続き」。①ホストの確かめ → ②本人の署名を確かめ、使い切ってから開ける → ③入れて確かめる → ④送信 → ⑤結果を待つ → ⑥閉じる。
   * ②から⑥の間に needs_user へ戻さない。封の値を入れた session は、この時から画面の写真も入力も返さない。
   * values が在る時（register）は、封でない欄も、ここで一緒に入れる。
   */
  async sealAndSubmit({ page, browser, record, input, recipe, values }) {
    // sealEntered: 封の値を 1 つでもページに入れたか（値は無い）。ended: ブラウザの session が終わったか。
    const present = () => ({ id: input.id, state: record.state, expiresAt: record.expiresAt, sequence: record.sequence ?? 0, requiresReview: Boolean(record.requiresReview), sealEntered: Boolean(record.sealed), ended: !record.session });
    const offered = input.sealed; input.sealed = undefined;
    const sealFields = recipe.fields.filter(field => field.seal);
    const selectors = sealFields.map(field => field.selector);
    const finish = async (state, seal, reason, extra = {}) => {
      if (record.sealed) await clearSealFields(page, selectors);
      await browser.close().catch(() => {});
      record.session = null; record.state = state; record.sealPending = false; delete record.sealSign; if (reason) record.reason = reason;
      await this.ctx.storage.put('record', record); await this.ctx.storage.deleteAlarm();
      return json({ ...present(), seal, ...(reason ? { reason } : {}), ...extra });
    };
    const hostsAllowed = async () => { const hosts = await hostsOf(page, recipe.submit, selectors); return hosts.sameForm && recipe.domains.includes(hosts.page) && recipe.domains.includes(hosts.action) && recipe.domains.includes(new URL(page.url()).hostname); };
    // ① 開ける前に、ページとフォームの送り先が、recipe のホストか。封の欄が、送信ボタンと同じフォームにあるか。
    if (!await hostsAllowed()) return finish('failed', 'host', 'host');
    // 本人の工程の後（「続ける」）は、最初と同じフォームの確かめを、もう 1 回行う。落ちたら、開けずに閉じる。
    if (!values && !(await inspectForm(page, recipe, { values: null, sealed: true, afterPerson: true })).safe) return finish('failed', 'form', 'form');
    // 「続ける」の後は、画面に今入っている値が、初めに署名した値と同じ時だけ開く（署名は record にあり、値は残していない）。
    const given = values ?? await readPage(page, recipe, record.sealSign?.nonce);
    const signed = values ? offered : { ...offered, sign: record.sealSign };
    let unsealed = null;
    try { if (given) unsealed = await openSealed(this.env, signed, { recipe, job: input.id, values: given }); }
    catch (error) {
      if (!(error instanceof SealSignsDown)) throw error;
      // 使った署名の記録が止まっている。開けずに待つ（本人の「続ける」で、もう 1 回試す）。
      if (values) return this.handOver({ page, record, recipe, values, sign: signed.sign, present });
      return json({ ...present(), seal: 'pending' });
    }
    if (!unsealed) {
      // 署名が違う・使い終わった・開けられない・検査に落ちた。封の値は何も入れていないので、本人に画面を渡す（封の欄は空）。
      if (values) await fillFields(page, entriesOf(recipe, values)).catch(() => {});
      record.sealPending = false; delete record.sealSign; record.requiresReview = true; record.state = 'needs_user';
      await this.ctx.storage.put('record', record);
      return json({ ...present(), seal: 'rejected' });
    }
    try {
      // ここから先、この session は画面の写真も入力も返さない。値を入れる前に、印を残す（値は残さない）。
      record.sealed = true; record.sealPending = false; await this.ctx.storage.put('record', record);
      let filled = true;
      try {
        if (values) await fillFields(page, entriesOf(recipe, values));
        // ③ 番号は文字の入力と同じ。画像は扱わない。
        for (const field of sealFields) {
          await page.$eval(field.selector, (element, text) => {
            if (!(element instanceof HTMLInputElement) || element.type === 'file') throw Error('field');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, text);
            element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
          }, unsealed.number);
        }
        const checks = [
          ...entriesOf(recipe, given),
          ...sealFields.map(field => ({ selector: field.selector, value: unsealed.number })),
        ];
        filled = await fieldsHold(page, checks);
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
  /** 封を開けずに、封でない欄だけを入れた画面を本人に渡す。署名は、本人が「続ける」を押すまで record に置く（値は置かない）。 */
  async handOver({ page, record, recipe, values, keys, sign, present }) {
    await fillFields(page, entriesOf(recipe, values, keys)).catch(() => {});
    await markPage(page, sign.nonce);
    record.sealPending = true; record.sealSign = sign; record.requiresReview = true; record.state = 'needs_user'; await this.ctx.storage.put('record', record);
    return json({ ...present(), seal: 'pending' });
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
        // 本人の署名が無い・違う・期限切れの封は、使わない（番号の欄を空けて、本人に画面を渡す）。
        const sealOffered = input.sealed !== undefined && await sealSigned(input.sealed, { recipe, job: input.id, values: input.values });
        const sealRefused = input.sealed !== undefined && !sealOffered;
        if (sealRefused) input.sealed = undefined;
        // Inspect the live form first. A changed registration page must not receive a guessed value or an automatic submit.
        const form = await inspectForm(page, recipe, { values: input.values, sealed: sealOffered, afterPerson: false });
        if (sealOffered) {
          // 封つき: フォームが 1 回で済む形なら、その場で最後の一続きを行う。人の工程が要る形なら、封の欄を空のまま、ほかの欄を入れて本人に画面を渡し、
          // 本人が「続ける」を押した時（resume。Noah がもう 1 回、封をしたまま送る）に、最後の一続きを行う。
          if (form.safe) { const reply = await this.sealAndSubmit({ page, browser, record, input, recipe, values: input.values }); if (!record.session) browser = null; return reply; }
          return this.handOver({ page, record, recipe, values: input.values, keys: form.keys, sign: input.sealed.sign, present });
        }
        let filled = false;
        const entries = entriesOf(recipe, input.values, form.keys);
        if (entries.length || form.safe) {
          try { await fillFields(page, entries); filled = await fieldsHold(page, entries); } catch { /* A changed field is handed to the owner without submitting. */ }
          if (filled && form.safe) await page.click(recipe.submit);
        }
        record.requiresReview = !form.safe || !filled;
        record.state = 'needs_user'; await this.ctx.storage.put('record', record);
        return json({ ...present(), ...(sealRefused ? { seal: 'rejected' } : {}) });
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
