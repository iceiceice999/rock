// One avokado desk owns the account and the journal. A device is a cost centre,
// never a marketplace identity. Only the Mac connector can commit a send.
import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  COCONALA_DESK_POLICY as policy,
  proposalWinRate,
} from '../lib/sky-gig-desk.ts';
import { postingFromCoconalaPage } from '../lib/noah-coconala-pages.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from '../lib/noah-business.ts';
import { noahWorkRevenueReceipt } from '../lib/noah-work-revenue-receipt.ts';
import { actionInput, sha } from '../toolkits/noah-coconala/jobs.mjs';
import { draftFromArchive, schemeFor, trial } from './eve-revenue-scheme.mjs';

export const day = (ms = Date.now()) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const digest = (value) => sha(JSON.stringify(value));
const target = 300000;
const numeric = (s) => typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s);
const yen = (v) => Number.isSafeInteger(v) && v >= 0 && v < 100000000;
function check(valid, reason) {
  if (!valid) throw Error(reason);
}

export function offerFor(page, today) {
  const scheme = schemeFor(page, today);
  if (!scheme) return null;
  const { source, decision, estimate: e } = scheme;
  if (decision.status === '見送り') return { source, skip: decision.reasons };
  const posting = postingFromCoconalaPage(page);
  // Price only the named deliverable. Include the expected cost of lost proposals.
  const sales =
    policy.ownerMinuteValueYen *
    (policy.ownerMinutesPerOrder +
      Math.ceil(policy.ownerMinutesPerProposal / proposalWinRate()));
  const unitCost = e.minutes * e.minuteYen + e.work;
  // A product count is not a count of words, revisions or posts. Never infer
  // volume from the advertised budget. Ambiguous counts need a new quote.
  const counts = ['copy', 'social'].includes(scheme.key)
    ? [
        ...new Set(
          Array.from(
            (page.title + ' ' + page.brief)
              .normalize('NFKC')
              .matchAll(/商品(?:数|合計|全)?\s*[：:]?\s*(\d+)\s*(?:点|種類)/gu),
            (m) => Number(m[1]),
          ),
        ),
      ]
    : [];
  const quantity = counts[0] ?? 1;
  if (counts.length > 1 || quantity < 1 || quantity > 10)
    return { source, skip: ['商品数が不明確または1回の制作上限を超過'] };
  const unit =
    quantity === 1 ? scheme.unit : scheme.unit.replace('1点', quantity + '点');
  const cost = sales + quantity * unitCost;
  const keep = 10000 - policy.platformFeeBps - policy.reserveBps;
  const price =
    quantity *
    Math.max(
      e.price,
      Math.ceil(
        ((sales + unitCost + policy.minimumMarginYen) * 10000) / keep / 500,
      ) * 500,
    );
  if (posting.budgetMaxYen === null || price > posting.budgetMaxYen)
    return {
      source,
      skip: ['提案単位で営業費を含む価格が予算内に収まるか未確認'],
    };
  const projected =
    price -
    cost -
    Math.ceil((price * policy.platformFeeBps) / 10000) -
    Math.ceil((price * policy.reserveBps) / 10000);
  const due = day(
    Date.parse(source.closesOn + 'T00:00:00+09:00') +
      (3 + Math.floor((quantity - 1) / 3)) * 86400000,
  );
  if (posting.deliveryOn && posting.deliveryOn < due)
    return { source, skip: ['募集終了後に制作と確認の時間を確保できない'] };
  const message = [
    'avokadoです。' + unit + 'を' + price + '円でご提案します。',
    (quantity > 1 ? '各商品について「' : '今回お届けするのは「') +
      scheme.acceptance.join('、') +
      '」をまとめたテキスト1点です。',
    scheme.scope,
    scheme.instruction,
    '上記の範囲で、端末内の生成AIを下書きに使用し、内容を確認してから納品します。',
    '募集終了日までに必要な素材がそろった場合の納品予定日は' + due + 'です。',
    'この範囲とAIの使用でよろしいか、購入前にご確認をお願いします。',
  ]
    .filter(Boolean)
    .join('\n');
  const { applicants: _applicants, orderRate: _orderRate, ...terms } = page;
  return {
    source,
    quantity,
    unit,
    worker: scheme.key + '-' + scheme.variant,
    scheme,
    terms: digest(terms),
    message,
    price,
    due,
    projected,
    jobsForTarget: Math.ceil(target / projected),
    applicationsForTarget: Math.ceil(
      Math.ceil(target / projected) / proposalWinRate(),
    ),
    assumptions: {
      winRate: proposalWinRate(),
      saleCost: sales,
      unitCost,
      feeBps: policy.platformFeeBps,
      reserveBps: policy.reserveBps,
    },
  };
}

export function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = lstatSync(dir);
  check(
    st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077),
    '専用フォルダの所有者・権限を確認してください',
  );
  return dir;
}
export function save(path, bytes) {
  const tmp = path + '.' + randomUUID();
  writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
  renameSync(tmp, path);
}
export function readInput(file) {
  if (!existsSync(file)) return null;
  const st = lstatSync(file);
  check(
    st.isFile() &&
      st.size <= (file.endsWith('/order.proof.json') ? 196608 : 65536) &&
      st.uid === process.getuid() &&
      !(st.mode & 0o022),
    '確認記録のサイズまたは権限が不正です',
  );
  return JSON.parse(readFileSync(file, 'utf8'));
}

// Pin four independent public keys. No signing key belongs on a production worker.
export const issuer = Object.freeze({
  apply: 'broker',
  order: 'market',
  review: 'jev',
  deliver: 'broker',
  accepted: 'market',
  paid: 'wallet',
});
export function trustFor(config) {
  check(numeric(config?.seller), '事業用の出品者IDが未設定です');
  check(
    ['own', 'company'].includes(config.route),
    '出品者と実行端末の関係が未確認です',
  );
  const keys = {};
  const pins = new Set();
  for (const name of new Set(Object.values(issuer))) {
    const pem = config[name];
    check(
      typeof pem === 'string' && pem.startsWith('-----BEGIN PUBLIC KEY-----'),
      '公開鍵が必要です',
    );
    const key = createPublicKey(pem);
    check(key.asymmetricKeyType === 'ed25519', '署名方式を確認してください');
    pins.add(key.export({ type: 'spki', format: 'pem' }));
    keys[name] = key;
  }
  check(pins.size === 4, '実行・取引・検収・入金の確認者を分離してください');
  return {
    seller: config.seller,
    route: config.route,
    keys,
    pin: digest([config.seller, config.route, ...pins]),
  };
}

function ticket(dir, trust, request, verified) {
  const file = join(dir, request.step);
  save(file + '.request.json', JSON.stringify(request, null, 2) + '\n');
  if (!trust) return null;
  const proof = readInput(file + '.proof.json');
  if (!proof) return null;
  const { body, signature } = proof;
  check(
    body?.request === digest(request) &&
      typeof signature === 'string' &&
      verify(
        null,
        Buffer.from(JSON.stringify(body)),
        trust.keys[issuer[request.step]],
        Buffer.from(signature, 'base64'),
      ),
    '対象または署名の不一致',
  );
  verified.push([file, digest(proof)]);
  return body;
}

export function journal(root, { readOnly = false } = {}) {
  const db = new DatabaseSync(
    join(readOnly ? root : privateDir(root), 'orders.sqlite'),
    { readOnly },
  );
  if (!readOnly)
    db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS jobs(' +
        'id TEXT PRIMARY KEY, state TEXT NOT NULL, record TEXT NOT NULL, room TEXT UNIQUE,' +
        'deposit TEXT UNIQUE, applied TEXT, revision INTEGER NOT NULL DEFAULT 0);' +
        'CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY,value TEXT NOT NULL)',
    );
  function setting(name, initial) {
    if (!readOnly)
      db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)').run(
        name,
        initial,
      );
    return db.prepare('SELECT value FROM settings WHERE name=?').get(name)
      .value;
  }
  const device = setting('device', readOnly ? null : randomUUID());
  const rows = () =>
    db
      .prepare('SELECT record FROM jobs ORDER BY rowid')
      .all()
      .map((r) => JSON.parse(r.record));
  function update(r, state, fields = {}) {
    const next = { ...r, ...fields, state, revision: r.revision + 1 };
    const result = db
      .prepare(
        'UPDATE jobs SET state=?,record=?,room=?,deposit=?,applied=?,revision=? WHERE id=? AND revision=?',
      )
      .run(
        state,
        JSON.stringify(next),
        next.room ?? null,
        next.deposit ?? null,
        next.applied ?? null,
        next.revision,
        r.id,
        r.revision,
      );
    check(result.changes === 1, '別の処理が進行中です');
    Object.assign(r, next);
  }
  function add(offer) {
    const id = offer.source.id;
    check(
      numeric(id) &&
        !offer.skip &&
        offer.projected > 0 &&
        offer.source.url === 'https://coconala.com/requests/' + id,
      '応募対象外です',
    );
    const r = {
      id,
      device,
      offer,
      revision: 0,
      state: 'trial',
      apply: randomUUID(),
      deliver: randomUUID(),
    };
    return (
      db
        .prepare('INSERT OR IGNORE INTO jobs(id,state,record) VALUES(?,?,?)')
        .run(id, r.state, JSON.stringify(r)).changes === 1
    );
  }
  function paused() {
    // A refresh cannot clear the brake. Reconcile the connector receipts first.
    const recent = rows()
      .flatMap((r) => [
        ...(r.appliedAt
          ? [
              {
                time: r.appliedAt,
                ok: !['applying', 'apply_check'].includes(r.state),
              },
            ]
          : []),
        ...(r.deliveryAt
          ? [
              {
                time: r.deliveryAt,
                ok: !['delivering', 'deliver_check'].includes(r.state),
              },
            ]
          : []),
      ])
      .sort((a, b) => b.time - a.time)
      .slice(0, 3);
    return recent.length === 3 && recent.every((r) => !r.ok);
  }
  function report(now) {
    const month = day(now).slice(0, 7);
    const jobs = rows();
    const paid = jobs.filter(
      (r) => r.state === 'paid' && r.month === month && r.device === device,
    );
    const net = paid.reduce((n, r) => n + r.net, 0);
    return {
      device,
      month,
      target,
      confirmed: paid.length,
      net,
      linked: !!db
        .prepare("SELECT 1 FROM settings WHERE name='identity'")
        .get(),
      gap: Math.max(0, target - net),
      outboundPaused: paused(),
      jobs: jobs.map(({ id, state, offer, receipt }) => ({
        id,
        state,
        price: offer.price,
        receipt,
        quantity: offer.quantity,
        projected: offer.projected,
        neededIfSameMargin: Math.ceil(
          Math.max(0, target - net) / offer.projected,
        ),
      })),
    };
  }
  return {
    add,
    rows,
    paused,
    report,
    identityMatches: (trust) => {
      const registered = db
        .prepare("SELECT value FROM settings WHERE name='identity'")
        .get();
      return !registered || registered.value === trust.pin;
    },
    update,
    close: () => db.close(),
    bind: (trust) =>
      check(
        setting('identity', trust.pin) === trust.pin,
        '事業者または公開鍵が登録時と異なります',
      ),
    reserve(r, appliedAt, proposal) {
      const today = day(appliedAt);
      db.exec('BEGIN IMMEDIATE');
      try {
        const count = db
          .prepare('SELECT count(*) AS n FROM jobs WHERE applied=?')
          .get(today).n;
        check(count < policy.dailyProposalLimit, '当日上限');
        update(r, 'applying', { applied: today, appliedAt, proposal });
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    nextTurn: () =>
      Number(
        db
          .prepare(
            "INSERT INTO settings VALUES('turn','0') ON CONFLICT(name) DO UPDATE SET value=value+1 RETURNING value",
          )
          .get().value,
      ),
  };
}

function grant(proof, now) {
  check(
    proof.allowed === true &&
      proof.ownerApproved === true &&
      proof.platformPermitted === true &&
      Number.isSafeInteger(proof.expires) &&
      proof.expires > now,
    '操作の許可または有効期限を確認してください',
  );
}

export async function advance(
  r,
  { ledger, root, trust, connector, refresh, infer, signal, clock = Date.now },
) {
  const { id, offer: o } = r;
  const dir = privateDir(join(root, id));
  const change = (state, fields) => ledger.update(r, state, fields);
  const zip = join(dir, 'agent.zip');
  const file = join(dir, 'avokado-' + id + '.txt');
  const verified = [];
  const ask = (step, fields) =>
    ticket(
      dir,
      trust,
      {
        version: 1,
        site: 'coconala',
        seller: trust?.seller ?? null,
        route: trust?.route ?? null,
        device: r.device,
        id,
        step,
        terms: o.terms,
        agent: r.agent,
        quantity: o.quantity,
        price: o.price,
        due: o.due,
        ...fields,
      },
      verified,
    );
  if (trust) ledger.bind(trust);
  if (!trust && !['trial', 'proposal'].includes(r.state)) return;
  if (
    !trust &&
    r.state === 'proposal' &&
    existsSync(join(dir, 'apply.request.json'))
  ) {
    if (day(clock()) > o.source.closesOn) change('expired');
    return;
  }
  const orderProof = () =>
    ask('order', { requestId: r.apply, proposal: r.proposal });
  function permit(step, proof) {
    const desk = NOAH_ACCOUNTS.find((a) => a.id === 'coconala');
    const rule = noahEarnRule(desk, step, trust.route, day(clock()));
    check(
      !['forbidden', 'unknown'].includes(rule),
      'この運転方法では売り場の利用条件を確認できません',
    );
    check(!ledger.paused(), '送信の連続失敗を照合してください');
    grant(proof, clock());
  }
  function authorize(proof, deadline) {
    for (const [name, hash] of verified) {
      check(
        digest(readInput(name + '.proof.json')) === hash,
        '送信前に記録が変更または撤回されました',
      );
    }
    signal.throwIfAborted();
    check(
      !existsSync(join(root, 'STOP')) && day(clock()) <= deadline,
      '期限切れまたは停止中',
    );
    grant(proof, clock());
  }
  // The Mac connector has a durable journal. Reserve the desk only after
  // staging and after the browser's receipt exists, just before its send.
  async function dispatch(key, action, path, proof, deadline, reserve) {
    const validate = () => authorize(proof, deadline);
    if (connector.transact) {
      let reserved = false;
      const receipt = await connector.transact(
        key,
        action,
        path,
        trust.seller,
        () => {
          validate();
          reserve();
          reserved = true;
        },
      );
      if (!reserved) {
        if (receipt.state === 'blocked') {
          change(r.state, { blockedGrant: digest(proof), receipt: 'blocked' });
          return null;
        }
        throw Error('送信前の受付状態を確認してください');
      }
      return receipt;
    }
    reserve();
    return connector.send(key, action, path, trust.seller, validate);
  }
  // A crash can leave the browser receipt ahead of the desk journal. Read it,
  // never call send again, even when the connector has no matching entry.
  if (
    ['applying', 'apply_check', 'delivering', 'deliver_check'].includes(r.state)
  ) {
    if (!connector?.status) return;
    const apply = r.state.startsWith('apply');
    const receipt = connector.status(apply ? r.apply : r.deliver);
    if (!['completed', 'owner_confirmed'].includes(receipt.state)) return;
    change(apply ? 'applied' : 'delivered', { receipt: receipt.state });
  }
  if (r.state === 'trial') {
    if (day(clock()) > o.source.closesOn) return change('expired');
    const result = await trial(o.scheme, infer, signal);
    if (!result.compiled)
      return change('failed_trial', { checks: result.checks });
    save(zip, result.compiled.bytes);
    save(join(dir, 'proposal.txt'), o.message + '\n');
    save(
      join(dir, 'estimate.json'),
      JSON.stringify(
        {
          source: o.source.url,
          unit: o.unit,
          quantity: o.quantity,
          price: o.price,
          projected: o.projected,
          assumptions: o.assumptions,
          jobsForTarget: o.jobsForTarget,
          applicationsForTarget: o.applicationsForTarget,
          paidYen: null,
        },
        null,
        2,
      ) + '\n',
    );
    change('proposal', {
      agent: sha(result.compiled.bytes),
      checks: result.checks,
      selections: result.selections,
    });
  }
  if (r.state === 'proposal') {
    if (day(clock()) > o.source.closesOn) return change('expired');
    const action = actionInput('apply', {
      requestId: r.apply,
      target: id,
      message: o.message,
      price: o.price,
      due: o.due,
    });
    const proof = ask('apply', {
      action,
      requestId: r.apply,
      source: o.source.url,
    });
    if (!proof || !connector || connector.enabled === false) return;
    if (r.blockedGrant === digest(proof)) return;
    permit(action.kind, proof);
    const current = await refresh(o.source.url);
    check(
      current?.terms === o.terms &&
        current.message === o.message &&
        current.price === o.price &&
        current.due === o.due &&
        !current.skip &&
        sha(readFileSync(zip)) === r.agent,
      '募集条件、担当または採算が変わりました',
    );
    signal.throwIfAborted();
    grant(proof, clock());
    check(day(clock()) <= o.source.closesOn, '募集期限を過ぎています');
    const receipt = await dispatch(
      r.apply,
      action,
      null,
      proof,
      o.source.closesOn,
      () => ledger.reserve(r, clock(), digest(action)),
    );
    if (!receipt) return;
    if (receipt.state !== 'completed')
      return change('apply_check', { receipt: receipt.state });
    change('applied', { receipt: 'completed' });
  }
  if (r.state === 'applied') {
    const proof = orderProof();
    if (!proof) return;
    if (proof.status === 'declined') return change('declined');
    const inputs = [proof.material].flat();
    check(
      proof.status === 'funded' &&
        proof.gross === o.price &&
        numeric(proof.room) &&
        proof.scopeAccepted === true &&
        proof.aiAllowed === true &&
        proof.redacted === true &&
        inputs.length === o.quantity &&
        new Set(inputs).size === o.quantity &&
        inputs.every(
          (value) =>
            typeof value === 'string' && value.trim() && value.length <= 3000,
        ),
      '契約・仮払い・素材の利用条件が未確認です',
    );
    change('ordered', { room: proof.room, order: digest(proof) });
  }
  if (r.state === 'ordered') {
    if (!trust) return;
    check(day(clock()) <= o.due, '納期の再確認が必要です');
    const proof = orderProof();
    const bytes = readFileSync(zip);
    check(
      proof && digest(proof) === r.order && sha(bytes) === r.agent,
      '素材または担当の変更',
    );
    const parts = [];
    for (const material of [proof.material].flat()) {
      check(!existsSync(join(root, 'STOP')), '停止中');
      parts.push(
        await draftFromArchive(o.worker, bytes, material, infer, signal),
      );
    }
    check(
      new Set(parts).size === o.quantity,
      '複数の商品に同じ原稿が割り当てられています',
    );
    const text =
      parts.length === 1
        ? parts[0]
        : parts.map((v, i) => '【商品' + (i + 1) + '】\n' + v).join('\n\n');
    save(file, text + '\n');
    change('draft', { artifact: sha(text + '\n') });
  }
  const work = { room: r.room, order: r.order, artifact: r.artifact };
  if (r.state === 'draft') {
    check(digest(orderProof()) === r.order, '注文が変更または撤回されました');
    check(
      day(clock()) <= o.due && sha(readFileSync(file)) === r.artifact,
      '成果物または納期の再確認',
    );
    const review = ask('review', { ...work, fields: o.scheme.acceptance });
    if (!review) return;
    check(
      review.pass === true && review.humanReviewed === true,
      '独立検収待ち',
    );
    const action = actionInput('deliver', {
      requestId: r.deliver,
      target: r.room,
      message: 'ご依頼の' + o.unit + 'をお送りします。内容をご確認ください。',
      filename: 'avokado-' + id + '.txt',
      sha256: r.artifact,
    });
    const proof = ask('deliver', {
      ...work,
      review: digest(review),
      requestId: r.deliver,
      action,
    });
    if (!proof || !connector || connector.enabled === false) return;
    if (r.blockedGrant === digest(proof)) return;
    permit(action.kind, proof);
    signal.throwIfAborted();
    const receipt = await dispatch(r.deliver, action, file, proof, o.due, () =>
      change('delivering', { deliveryAt: clock() }),
    );
    if (!receipt) return;
    if (receipt.state !== 'completed')
      return change('deliver_check', { receipt: receipt.state });
    change('delivered', { receipt: 'completed' });
  }
  if (r.state === 'delivered') {
    const proof = ask('accepted', { ...work, requestId: r.deliver });
    if (!proof) return;
    check(
      proof.status === 'accepted' &&
        Number.isSafeInteger(proof.acceptedAt) &&
        r.appliedAt <= r.deliveryAt &&
        r.deliveryAt <= proof.acceptedAt &&
        proof.acceptedAt <= clock(),
      '取引先の検収待ち',
    );
    change('accepted', {
      acceptance: digest(proof),
      acceptedAt: proof.acceptedAt,
    });
  }
  if (r.state === 'accepted') {
    check(
      digest(ask('accepted', { ...work, requestId: r.deliver })) ===
        r.acceptance,
      '検収が変更または撤回されました',
    );
    const p = ask('paid', { ...work, acceptance: r.acceptance });
    if (!p) return;
    check(
      p.status === 'bank_posted' &&
        p.currency === 'JPY' &&
        typeof p.deposit === 'string' &&
        /^[A-Za-z0-9_-]{1,100}$/.test(p.deposit) &&
        p.gross === o.price &&
        yen(p.fee) &&
        yen(p.bank) &&
        p.bank > 0 &&
        p.bank + p.fee === p.gross &&
        p.costFinal === true &&
        yen(p.direct) &&
        Number.isSafeInteger(p.postedAt) &&
        p.postedAt <= clock() &&
        p.postedAt >= r.acceptedAt,
      '着金・手数料・直接費が一致しません',
    );
    const amounts = noahWorkRevenueReceipt(
      {
        combinationId: r.agent,
        version: 1,
        author: { kind: 'eve' },
        authorRelation: 'self',
        receipts: [
          {
            stage: 'approved',
            amountYen: o.price,
            source: 'coconala',
            reference: r.acceptance,
          },
          {
            stage: 'paid',
            amountYen: p.bank,
            source: 'wallet',
            reference: p.deposit,
          },
          {
            stage: 'cost',
            amountYen: p.direct,
            source: 'wallet',
            reference: digest(p),
          },
        ],
      },
      trust.seller,
    );
    check(
      amounts.paidYen !== null && amounts.costYen !== null,
      '金額の照合待ち',
    );
    change('paid', {
      deposit: p.deposit,
      month: day(p.postedAt).slice(0, 7),
      net: amounts.paidYen - amounts.costYen,
      bank: p.bank,
      fee: p.fee,
      direct: p.direct,
      reference: digest(p),
    });
  }
}
