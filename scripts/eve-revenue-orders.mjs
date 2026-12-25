// One avokado desk owns the account and the journal. A device is a cost centre,
// never a marketplace identity. Only the Mac connector can commit a send.
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import {
  day,
  digest,
  numeric,
  orderRequest,
  privateDir,
  readInput,
  save,
  validatePayment,
  verifiedBody,
} from './eve-revenue-evidence.mjs';
export {
  day,
  digest,
  issuer,
  privateDir,
  readInput,
  save,
  trustFor,
} from './eve-revenue-evidence.mjs';
import { join } from 'node:path';
import {
  COCONALA_DESK_POLICY as policy,
  ORDER_PERSON_STATE,
  orderPersonHold,
  proposalWinRate,
} from '../lib/sky-gig-desk.ts';
import { NOAH_HAND_SOURCES } from '../lib/noah-hands.ts';
import { postingFromCoconalaPage } from '../lib/noah-coconala-pages.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from '../lib/noah-business.ts';
import { noahWorkRevenueReceipt } from '../lib/noah-work-revenue-receipt.ts';
import { sha } from '../toolkits/noah-coconala/jobs.mjs';
import { applyAction, deliverAction } from './eve-revenue-actions.mjs';
import { draftFromArchive, schemeFor, trial } from './eve-revenue-scheme.mjs';
import { profitFeedback, specificOffer } from './eve-revenue-feedback.mjs';

import { copyNotice, copyPolicy, copyShape, delegatedCopyReview, proposalHold, unattendedHold } from './eve-revenue-unattended.mjs';
import { monthlyPlan, monthlyTarget as target, quote } from './eve-revenue-plan.mjs';
function check(valid, reason) {
  if (!valid) throw Error(reason);
}

export function offerFor(page, today, unattended = false) {
  const scheme = schemeFor(page, today);
  if (!scheme) return null;
  const { source, decision, estimate: e } = scheme;
  if (decision.status === '見送り') return { source, skip: decision.reasons };
  const posting = postingFromCoconalaPage(page);
  // A product count is not a count of words, revisions or posts. Never infer
  // volume from the advertised budget. Ambiguous counts need a new quote.
  if (!Number.isInteger(page.applicants) || page.applicants < 0)
    return { source, skip: ['応募人数を確認できない'] };
  let quantity = 1;
  if (['copy', 'social'].includes(scheme.key)) {
    const text = (page.title + ' ' + page.brief).normalize('NFKC').replace(/\s+/gu, '');
    const ambiguous = /(?:商品(?:数|合計|全)?:?)?(?:約|およそ|複数|数|[一二三四五六七八九十]+)(?:\d+)?(?:点|種類|商品)|\d+(?:点|種類|商品)?(?:〜|~|-|から|～)\d+(?:点|種類|商品)|\d+(?:点|種類|商品)(?:以上|以下|前後|程度|ほど)|\d+(?:点|種類)の商品/u;
    const counts = new Set(Array.from(text.matchAll(/商品(?:数|合計|全)?:?(\d+)(?:点|種類)|(\d+)商品/gu),
      match => Number(match[1] ?? match[2])));
    quantity = [...counts][0] ?? 1;
    if (ambiguous.test(text) || counts.size > 1 || quantity < 1 || quantity > 10)
      return { source, skip: ['商品数が不明確または1回の制作上限を超過'] };
  }
  const unit =
    quantity === 1 ? scheme.unit : scheme.unit.replace('1点', quantity + '点');
  const { price, projected, assumptions } = quote(e, quantity);
  if (posting.budgetMaxYen === null || price > posting.budgetMaxYen)
    return {
      source,
      skip: ['提案単位で営業費を含む価格が予算内に収まるか未確認'],
    };
  const due = day(
    Date.parse(source.closesOn + 'T00:00:00+09:00') +
      (3 + Math.floor((quantity - 1) / 3)) * 86400000,
  );
  if (posting.deliveryOn && posting.deliveryOn < due)
    return { source, skip: ['募集終了後に制作と確認の時間を確保できない'] };
  const automaticCopy = unattended && scheme.key === 'copy' && quantity === 1;
  const message = [
    'avokadoです。' + unit + 'を' + price + '円でご提案します。',
    (quantity > 1 ? '各商品について「' : '今回お届けするのは「') +
      scheme.acceptance.join('、') +
      '」をまとめたテキスト1点です。',
    automaticCopy ? scheme.scope.replace('商標・競合調査は人が行う。', '') : scheme.scope,
    scheme.instruction,
    automaticCopy ? copyNotice : '上記の範囲で、端末内の生成AIを下書きに使用し、内容を確認してから納品します。',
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
    unattended: unattendedHold(page, scheme.key),
    message,
    price,
    due,
    projected,
    jobsForTarget: Math.ceil(target / projected),
    applicationsForTarget: Math.ceil(
      Math.ceil(target / projected) / proposalWinRate(),
    ),
    assumptions,
  };
}

function ticket(dir, trust, request, verified) {
  const file = join(dir, request.step);
  save(file + '.request.json', JSON.stringify(request, null, 2) + '\n');
  if (!trust) return null;
  const proof = readInput(file + '.proof.json');
  if (!proof) return null;
  const body = verifiedBody(proof, request, trust);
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
  // Read the pin and the journal from the same account. Never bind an identity
  // or open a connector when evaluating results.
  function feedback(now) {
    const pin = db.prepare("SELECT value FROM settings WHERE name='identity'").get()?.value;
    return profitFeedback(root, device, pin, () =>
      db.prepare('SELECT id,state,record,deposit,room,revision FROM jobs ORDER BY rowid').iterate(), now);
  }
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
        offer.source.url === NOAH_HAND_SOURCES['coconala-requests'].page(id),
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
    const linked = !!db.prepare("SELECT 1 FROM settings WHERE name='identity'").get();
    const gap = Math.max(0, target - net);
    const usedToday = jobs.filter((r) => r.applied === day(now)).length;
    return {
      device,
      month,
      target,
      confirmed: paid.length,
      net: linked ? net : null,
      linked,
      gap: linked ? gap : null,
      plan: monthlyPlan(now, linked ? gap : target, usedToday),
      outboundPaused: paused(),
      jobs: jobs.map(({ id, state, offer, receipt }) => ({
        id,
        state,
        price: offer.price,
        receipt,
        quantity: offer.quantity,
        projected: offer.projected,
        neededIfSameMargin: Math.ceil(
          gap / offer.projected,
        ),
      })),
    };
  }
  return {
    add,
    rows,
    feedback,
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
    reserve(r, appliedAt, proposal, delegation) {
      const today = day(appliedAt);
      db.exec('BEGIN IMMEDIATE');
      try {
        const count = db
          .prepare('SELECT count(*) AS n FROM jobs WHERE applied=?')
          .get(today).n;
        check(count < policy.dailyProposalLimit, '当日上限');
        update(r, 'applying', { applied: today, appliedAt, proposal, delegation });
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
  { ledger, root, trust, connector, refresh, infer, signal, clock = Date.now, settleOnly = false, unattended = false },
) {
  if (settleOnly && (connector || !['applied', 'delivered', 'accepted'].includes(r.state))) return;
  const { id } = r;
  let o = r.offer;
  const dir = privateDir(join(root, id));
  const change = (state, fields) => ledger.update(r, state,
    ['paid', 'declined', 'failed_trial'].includes(state)
      ? { ...fields, settledAt: clock() } : fields);
  const zip = join(dir, 'agent.zip');
  const file = join(dir, 'avokado-' + id + '.txt');
  const verified = [];
  const ask = (step, fields) =>
    ticket(dir, trust, orderRequest(r, trust, step, fields), verified);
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
  // 受注の後に、本人が要る条件（電話・面談など）が出てきたら、止めて知らせる。勝手に断らない・勝手に進めない。
  function personHold(proof) {
    const hold = proof?.status === 'funded' ? orderPersonHold([proof.material].flat()) : null;
    if (hold && r.state !== hold.state) change(hold.state, { heldFrom: r.state, person: hold.kind });
    return hold;
  }
  function permit(step, proof) {
    if (unattended)
      check(trust.route === 'own' && proof.unattended === true,
        '本人名義の自動運転に対する署名が必要です');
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
  if (r.state === ORDER_PERSON_STATE) {
    const proof = orderProof();
    if (!proof) return;
    if (proof.status === 'declined') return change('declined');
    if (proof.status !== 'funded' || personHold(proof)) return;
    change(r.heldFrom, { heldFrom: undefined, person: undefined });
  }
  if (r.state === 'trial') {
    if (day(clock()) > o.source.closesOn) return change('expired');
    const decision = ledger.feedback(clock()).select(o);
    if (decision.method === 'specific-v1') o = specificOffer(o);
    const result = await trial(o.scheme, infer, signal);
    if (!result.compiled)
      return change('failed_trial', { offer: o, decision, checks: result.checks });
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
          decision,
          jobsForTarget: o.jobsForTarget,
          applicationsForTarget: o.applicationsForTarget,
          paidYen: null,
        },
        null,
        2,
      ) + '\n',
    );
    change('proposal', {
      offer: o,
      decision,
      agent: sha(result.compiled.bytes),
      checks: result.checks,
      selections: result.selections,
    });
  }
  if (r.state === 'proposal') {
    if (day(clock()) > o.source.closesOn) return change('expired');
    if (unattended) check(!proposalHold(o), '自動応募の条件が未確認です');
    const action = applyAction(r);
    const proof = ask('apply', {
      action,
      requestId: r.apply,
      source: o.source.url,
    });
    if (!proof || !connector || connector.enabled === false) return;
    if (r.blockedGrant === digest(proof)) return;
    permit(action.kind, proof);
    const refreshed = await refresh(o.source.url);
    const current = o.scheme.method === 'specific-v1' && refreshed && !refreshed.skip
      ? specificOffer(refreshed) : refreshed;
    check(
      current?.terms === o.terms &&
        (!unattended || !proposalHold(current)) &&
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
      () => ledger.reserve(r, clock(), digest(action),
        unattended && o.message.includes(copyNotice) && proof.reviewPolicy === copyPolicy ? digest(proof) : undefined),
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
    if (settleOnly) return;
    if (personHold(proof)) return;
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
    if (personHold(proof)) return;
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
    const order = orderProof();
    if (personHold(order)) return;
    check(order && digest(order) === r.order, '注文が変更または撤回されました');
    const artifact = readFileSync(file);
    check(
      day(clock()) <= o.due && sha(artifact) === r.artifact,
      '成果物または納期の再確認',
    );
    const review = ask('review', { ...work, fields: o.scheme.acceptance });
    if (!review) return;
    const delegated = unattended && r.delegation && review.humanReviewed === false;
    if (delegated) {
      const approval = ask('apply', {
        action: applyAction(r), requestId: r.apply, source: o.source.url,
      });
      check(approval && digest(approval) === r.delegation &&
        delegatedCopyReview(o, trust.route, approval, order, review) &&
        copyShape(artifact.toString('utf8'), order.material), '独立検収または委任条件の確認待ち');
    } else check(review.pass === true && review.humanReviewed === true, '独立検収待ち');
    const action = deliverAction(r);
    const proof = ask('deliver', {
      ...work,
      review: digest(review),
      requestId: r.deliver,
      action,
    });
    if (!proof || !connector || connector.enabled === false) return;
    if (r.blockedGrant === digest(proof)) return;
    permit(action.kind, proof);
    if (delegated) check(proof.reviewPolicy === copyPolicy, '納品の委任範囲が異なります');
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
    validatePayment(p, r, clock());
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
