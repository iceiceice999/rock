/*
 * Evidence-oriented implementations for Eve's 04, 05, 07 and 09 agents.
 *
 * This module deliberately has no imports. It runs in a browser, a worker, or
 * Node's test runner. It never fetches a URL and it never sends a message. A
 * caller must provide the text it is allowed to use.
 */

const DONE = new Set(['done', 'blocked', 'partial', 'failed', 'pending']);

export const examples = {
  '04': {
    subject: '架空の旧版機能を調べる',
    period: { from: '2026-11-01', to: '2026-12-31' },
    materials: [
      {
        id: 'A', title: '公開変更履歴', version: '1.2.3',
        publicationDate: '2026-12-03', state: 'publicly-accessible',
        body: '2026-12-03に機能Xを追加した。', claims: ['機能Xを追加した'],
      },
      {
        id: 'B', title: '旧版マニュアル', version: '1.2',
        publicationDate: '2026-11-30', state: 'login-required',
        url: 'https://example.invalid/manual-1.2',
      },
      {
        id: 'C', title: '個人のまとめ', version: '1.2',
        publicationDate: '2026-11-30', state: 'url-only',
        body: '原典未確認。機能Xは旧版にもあるとする。',
        url: 'https://example.invalid/summary',
      },
    ],
  },
  '05': {
    summary: '制作工程が止まった。制作物の名前と拒否ログは未提供。',
    completedArtifacts: [{ name:'資料一覧',exists:true },{ name: '構成図', exists: true }],
    steps:[{name:'資料の整理',requires:['資料一覧']},{name:'制作物の検収',requires:['完成した制作物']}],
    draftArtifacts: [{ name: '途中の下書き', exists: true }],
    stopBoundary: null,
    evidence: [],
  },
  '07': {
    brief: '30ページの公開資料を3日以内に要点表へ整理する。',
    facts: ['資料整理のサンプルを1件持つ', '週10時間対応できる'],
    candidates: [],
    history: [
      { candidate: 'A', outcome: 'reply' },
      { candidate: 'B', outcome: 'unknown' },
    ],
  },
  '09': {
    materials: [
      {
        id: 'A', title: '公開告知', publisher: '主催A',
        publicationDate: '2026-01-08', state: 'publicly-accessible',
        body: '1月8日に公開イベントを行う。',
        url: 'https://example.invalid/a',
      },
      {
        id: 'B', title: '公開告知の転載', publisher: '転載先',
        publicationDate: '2026-01-08', state: 'publicly-accessible',
        body: '1月8日に公開イベントを行う。',
        url: 'https://example.invalid/b',
      },
      {
        id: 'D', title: 'URLのみ', state: 'url-only', url:'https://example.invalid/d'
      },
      {
        id: 'C', title: '招待限定チャネル', state: 'invite-only',
        url: 'https://example.invalid/private',
      },
    ],
  },
};

function nowOf(ctx) {
  return (ctx && typeof ctx.now === 'string' && ctx.now) || new Date().toISOString();
}

function runIdOf(ctx, id, input) {
  return (ctx && typeof ctx.runId === 'string' && ctx.runId)
    || `${id}-${hash(JSON.stringify(input || {})).slice(0, 12)}`;
}

function hash(value) {
  // A stable non-cryptographic hash is enough for local deduplication. The
  // artifact records the algorithm so it cannot be mistaken for a signature.
  let h1 = 0x811c9dc5;
  const text = String(value || '');
  for (let i = 0; i < text.length; i += 1) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (`00000000${(h1 >>> 0).toString(16)}`).slice(-8);
}

function clean(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function textOf(material) {
  return clean(material && (material.body ?? material.text ?? material.content));
}

function sourceKey(material, body) {
  const url = clean(material && material.url).toLowerCase();
  // Identical supplied text is a repost candidate even when each copy has a
  // different URL. URL remains the fallback for URL-only materials.
  const identity = body || url || [material && material.title, material && material.publisher,
    material && material.publicationDate, material && material.version, body].map(clean).join('|');
  return hash(identity);
}

function ensureState(state) {
  const target = state && typeof state === 'object' ? state : {};
  if (!target.agentState || typeof target.agentState !== 'object') target.agentState = {};
  if (!target.agentState.sources || typeof target.agentState.sources !== 'object') target.agentState.sources = {};
  if (!target.agentState.handoffs || typeof target.agentState.handoffs !== 'object') target.agentState.handoffs = {};
  if (!target.agentState.proposals || typeof target.agentState.proposals !== 'object') target.agentState.proposals = {};
  return target;
}

function rememberSource(state, material, seenAt) {
  const body = textOf(material);
  const id = clean(material && material.id) || `source-${sourceKey(material, body)}`;
  const version = {
    hash: sourceKey(material, body),
    title: clean(material && material.title),
    version: clean(material && material.version),
    publicationDate: clean(material && material.publicationDate),
    seenAt,
  };
  const history = state.agentState.sources[id] || [];
  if (!history.some((item) => item.hash === version.hash)) history.push(version);
  state.agentState.sources[id] = history;
  return { id, version, history };
}

function materialState(material, body) {
  const declared = clean(material && material.state).toLowerCase();
  if (!body) {
    if (declared === 'invite-only' || declared === 'private') return 'invite-only';
    if (declared === 'login-required' || declared === 'members-only') return 'login-required';
    return 'url-only';
  }
  if (declared === 'invite-only' || declared === 'private') return 'provided-text-private';
  if (declared === 'login-required' || declared === 'members-only') return 'provided-text-login-required';
  return 'provided-text';
}

function groundedExcerpt(body) {
  return body ? body.slice(0, 600) : null;
}

function repostFingerprint(body) {
  return clean(body)
    .toLowerCase()
    .replace(/\b\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?\b/g, '<date>')
    .replace(/\b\d{1,2}月\d{1,2}日\b/g, '<date>')
    .replace(/[\d０-９]+/g, '<number>')
    .replace(/[、。,.!?！？:：;；「」『』()（）[\]【】]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pairContradictions(materials) {
  const contradictions = [];
  for (let i = 0; i < materials.length; i += 1) {
    for (let j = i + 1; j < materials.length; j += 1) {
      const a = materials[i];
      const b = materials[j];
      if (a.duplicateOf || b.duplicateOf) continue;
      for (const field of ['version', 'publicationDate']) {
        const left = clean(a[field]);
        const right = clean(b[field]);
        if (left && right && left !== right) {
          contradictions.push({ field, leftSource: a.id, rightSource: b.id, left, right, status: 'requires_verification' });
        }
      }
    }
  }
  return contradictions;
}

function compareMaterials(id, input, state, ctx) {
  const seenAt = nowOf(ctx);
  const raw = Array.isArray(input && input.materials) ? input.materials : [];
  if (!raw.length) {
    return { status: 'blocked', agentId: id, runId: runIdOf(ctx, id, input), reason: 'materials_required', sources: [], contradictions: [], evidence: [] };
  }
  const seen = new Map();
  const related = new Map();
  const materials = raw.map((original, index) => {
    const material = original && typeof original === 'object' ? original : { body: original };
    const body = textOf(material);
    const remembered = rememberSource(state, material, seenAt);
    const sourceId = clean(material.id) || remembered.id || `source-${index + 1}`;
    const item = {
      id: sourceId,
      title: clean(material.title),
      publisher: clean(material.publisher),
      version: clean(material.version),
      publicationDate: clean(material.publicationDate),
      url: clean(material.url),
      state: materialState(material, body),
      bodyProvided: Boolean(body),
      sourceHash: remembered.version.hash,
      groundedExcerpt: groundedExcerpt(body),
      claims: Array.isArray(material.claims) ? material.claims.map(clean).filter(Boolean) : [],
      evidence: Array.isArray(material.evidence) ? material.evidence.map(clean).filter(Boolean) : [],
      duplicateOf: null,
      nearDuplicateOf: null,
      dedupReason: null,
    };
    const duplicate = seen.get(item.sourceHash);
    if (duplicate) item.duplicateOf = duplicate;
    else seen.set(item.sourceHash, item.id);
    const relatedId = related.get(repostFingerprint(body));
    if (!item.duplicateOf && relatedId && body) {
      item.nearDuplicateOf = relatedId;
      item.dedupReason = 'near-identical-content-after-date-normalization';
    }
    if (body && !related.has(repostFingerprint(body))) related.set(repostFingerprint(body), item.id);
    return item;
  });
  const contradictions = pairContradictions(materials);
  const missing = materials.filter((item) => !item.bodyProvided);
  const status = materials.every((item) => item.bodyProvided)
    ? 'done'
    : materials.some((item) => item.bodyProvided) ? 'partial' : 'blocked';
  const evidence = materials.filter((item) => item.bodyProvided).map((item) => ({
    evidenceId: `${item.id}:${item.sourceHash}`,
    sourceId: item.id,
    sourceHash: item.sourceHash,
    excerpt: item.groundedExcerpt,
    claims: item.claims,
  }));
  return {
    status, agentId: id, runId: runIdOf(ctx, id, input), sources: materials,
    contradictions, evidence,
    independentEvidenceCount:materials.filter(x=>x.bodyProvided&&!x.duplicateOf&&!x.nearDuplicateOf).length,
    missingSources: missing.map((item) => ({ id: item.id, state: item.state, url: item.url })),
    groundedOnly: true,
    fetchedExternally: false,
  };
}

function handoff(input, state, ctx) {
  const source = input && typeof input === 'object' ? input : {};
  const artifact = {
    originalRequest: clean(source.originalRequest || source.summary) || null,
    completedArtifacts: Array.isArray(source.completedArtifacts) ? source.completedArtifacts.map(copyArtifact) : [],
    draftArtifacts: Array.isArray(source.draftArtifacts) ? source.draftArtifacts.map(copyArtifact) : [],
    stopBoundary: clean(source.stopBoundary) || null,
    evidence: Array.isArray(source.evidence) ? source.evidence.map(clean).filter(Boolean) : [],
    hypotheses: Array.isArray(source.hypotheses) ? source.hypotheses.map(clean).filter(Boolean) : [],
    restartableSteps: Array.isArray(source.restartableSteps) ? source.restartableSteps.map(clean).filter(Boolean) : [],
  };
  artifact.reusable = artifact.completedArtifacts.filter(x=>x.exists===true&&x.name).map(x=>x.name);
  artifact.blockedSteps = [];
  if(Array.isArray(source.steps)){
    for(const step of source.steps){
      if(!step||!step.name||!Array.isArray(step.requires))continue
      const missing=step.requires.filter(k=>!artifact.reusable.includes(k))
      if(missing.length)artifact.blockedSteps.push({name:step.name,missing})
      else artifact.restartableSteps.push(step.name)
    }
  }
  artifact.stoppedBy=({unsent:'未送信',disconnected:'通信切断',refusal:'明示拒否'})[source.event]||'未確認';
  const questions = [];
  if (!artifact.originalRequest) questions.push('制作依頼の原文または本人が確認した要旨を一つください？');
  else if (!artifact.stopBoundary) questions.push('最後に成功した工程と停止した境界（受理前・応答途中・ツール前・検収前）のどれかを一つ確認してください？');
  else if (!artifact.evidence.length) questions.push('成果物の存在または停止イベントを確認できる証拠を一つください？');
  const id = runIdOf(ctx, '05', input);
  const saved = { ...artifact, artifactHash: hash(JSON.stringify(artifact)), savedAt: nowOf(ctx), runId: id };
  state.agentState.handoffs[id] = saved;
  const status = artifact.originalRequest && artifact.stopBoundary && artifact.evidence.length ? 'done'
    : artifact.originalRequest || artifact.completedArtifacts.length || artifact.draftArtifacts.length ? 'partial' : 'pending';
  return { status, agentId: '05', runId: id, artifact: saved, singleQuestion: questions[0] || null, invented: false };
}

function copyArtifact(value) {
  if (typeof value === 'string') return { name: clean(value), exists: true };
  if (!value || typeof value !== 'object') return { name: '', exists: false };
  return { name: clean(value.name || value.path), exists: value.exists !== false, status: clean(value.status) || null, hash: clean(value.hash) || null };
}

function factList(input) {
  const raw = input && (input.facts || input.knownFacts || input.evidence);
  return Array.isArray(raw) ? raw.map((fact) => clean(typeof fact === 'string' ? fact : fact && (fact.text || fact.claim))).filter(Boolean) : [];
}

function containsFact(text, facts) {
  return facts.filter((fact) => text.includes(fact)).map((fact) => fact);
}

function draftText(angle, brief, facts) {
  const factsText = facts.length ? facts.map((fact) => `・${fact}`).join('\n') : '・提供された事実はありません。';
  if (angle === 'outcome') return `${brief || '案件の成果物'}\n対応できること\n${factsText}`;
  if (angle === 'process') return `${brief || '案件の成果物'}\n進め方\n1. 資料と条件を確認する。\n2. 根拠を残して整理する。\n3. 不明点を確認する。\n利用者から確認できた事実\n${factsText}`;
  return `${brief || '案件の成果物'}\n根拠\n${factsText}\n未提供の実績や結果は断定せず、納品前に確認する。`;
}

function proposalAgent(input, state, ctx) {
  const source = input && typeof input === 'object' ? input : {};
  const facts = factList(source);
  const brief = clean(source.brief || source.listing || source.request);
  const supplied = Array.isArray(source.candidates) ? source.candidates : [];
  const angles = ['outcome', 'process', 'evidence'];
  const drafts = [];
  for (let i = 0; i < 3; i += 1) {
    const candidate = supplied[i];
    const text = clean(candidate && (candidate.text || candidate.body)) || draftText(angles[i], brief, facts);
    const claims = Array.isArray(candidate && candidate.claims) ? candidate.claims.map(clean).filter(Boolean) : containsFact(text, facts);
    const unsupportedClaims = claims.filter((claim) => !facts.includes(claim));
    drafts.push({ sourceId: clean(candidate && candidate.id) || `generated-${i + 1}`, angle: angles[i], text, groundedClaims: claims.filter((claim) => !unsupportedClaims.includes(claim)), unsupportedClaims });
  }
  const history = Array.isArray(source.history) ? source.history : [];
  const outcomes = history.filter((item) => item && ['reply', 'accepted', 'rejected', 'withdrawn', 'unknown'].includes(item.outcome));
  const accepted = new Set(['reply', 'accepted']);
  const usable = outcomes.filter((item) => accepted.has(item.outcome) || item.outcome === 'rejected');
  const unsupportedObserved = usable.filter((item) => Array.isArray(item.unsupportedClaims) && item.unsupportedClaims.length).length;
  const persistedRubric = state.agentState.proposals.currentRubric;
  const baseRubric = persistedRubric && typeof persistedRubric === 'object'
    ? { fit: Number(persistedRubric.fit) || 2, evidence: Number(persistedRubric.evidence) || 2, clarity: Number(persistedRubric.clarity) || 2, unsupported: Number(persistedRubric.unsupported) || 2 }
    : { fit: 2, evidence: 2, clarity: 2, unsupported: 2 };
  const prior={...baseRubric};
  if (usable.length >= 5 && unsupportedObserved > 0) baseRubric.unsupported = 3;
  if (usable.length >= 5 && usable.some((item) => item.outcome === 'rejected' && item.reason === 'fit')) baseRubric.fit = 3;
  const learning = usable.length < 5
    ? { status: 'insufficient_sample', sampleSize: outcomes.length, changedRubric: false, reason: '少数の結果から採否や改善効果を断定しない。' }
    : {
      status: baseRubric.unsupported !== prior.unsupported || baseRubric.fit !== prior.fit ? 'updated' : 'observational',
      sampleSize: outcomes.length,
      usableSampleSize: usable.length,
      changedRubric: baseRubric.unsupported !== prior.unsupported || baseRubric.fit !== prior.fit,
      previousRubric: prior,
      newRubric: baseRubric,
      reason: baseRubric.unsupported !== prior.unsupported || baseRubric.fit !== prior.fit
        ? '十分な観測があり、根拠のない主張または適合不足が観測されたため重みを調整した。因果は断定しない。'
        : '結果は観測として保存し、因果を断定しない。',
    };
  // A learned rubric is used only after its sample gate passes. This keeps
  // the learning record meaningful: it changes the score, not just metadata.
  const rubric = learning.newRubric || learning.previousRubric || baseRubric;
  const blind = drafts.map((draft, index) => {
    const fit = brief && draft.text.includes(brief) ? 2 : brief ? 1 : 0;
    const evidence = draft.groundedClaims.length ? 2 : facts.length ? 0 : 1;
    const clarity = draft.text.length > 20 ? 2 : 1;
    const unsupported = draft.unsupportedClaims.length ? 0 : 2;
    const score = fit * rubric.fit + evidence * rubric.evidence + clarity * rubric.clarity + unsupported * rubric.unsupported;
    return { rationale: [fit===2?'案件条件を明記':'案件条件を要照合', evidence===2?'申告事実を引用':'根拠を要確認',draft.unsupportedClaims.length?'未確認の主張あり':'申告された主張に矛盾なし'],blindLabel: String.fromCharCode(65 + index), criteria: { fit, evidence, clarity, unsupported }, rubric, score, unsupportedClaims: draft.unsupportedClaims };
  });
  const id = runIdOf(ctx, '07', input);
  if (learning.changedRubric) state.agentState.proposals.currentRubric = { ...learning.newRubric };
  state.agentState.proposals[id] = { drafts, blindScores: blind, learning, savedAt: nowOf(ctx) };
  return { status: drafts.length === 3 ? 'done' : 'partial', agentId: '07', runId: id, drafts, blindScores: blind, learning, sent: false, sendAllowed: false };
}

export async function run(id, input = {}, state = {}, ctx = {}) {
  const target = ensureState(state);
  try {
    if (id === '04' || id === '09') return compareMaterials(id, input, target, ctx);
    if (id === '05') return handoff(input, target, ctx);
    if (id === '07') return proposalAgent(input, target, ctx);
    return { status: 'failed', agentId: id, runId: runIdOf(ctx, id, input), reason: 'unknown_agent' };
  } catch (error) {
    return { status: 'failed', agentId: id, runId: runIdOf(ctx, id, input), reason: 'implementation_error', error: String(error && error.message || error) };
  }
}

export { hash };
