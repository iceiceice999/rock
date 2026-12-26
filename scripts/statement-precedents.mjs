import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const DATA_FILES = {
  utterances: "data/precedents/utterances.jsonl",
  points: "data/precedents/points.jsonl",
  links: "data/precedents/links.jsonl",
  dispositions: "data/precedents/dispositions.jsonl",
  requirements: "data/precedents/requirements.jsonl",
};
const RECORD = "docs/structure/07-decisions-from-minutes.md";
const TIMELINE = "data/spec-timeline.json";
const CLASSES = ["support", "opposition", "superseded", "context", "unresolved", "out-of-scope", "future"];
const RELATIONS = new Set(["support", "opposition", "context", "unresolved", "out-of-scope"]);
const DECISIONS = new Set(["決定", "指示", "却下"]);
const PRECEDENTS = new Set([...DECISIONS, "希望", "案"]);
const SPEAKERS = new Set(["N", "V1", "V2", "R"]);
const CHAT_SOURCES = new Set(["claude-chat", "codex-chat", "chatgpt-chat"]);
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ZONE = /^(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const STAMP = /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d):[0-5]\d(?:\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const asList = (value) => Array.isArray(value) ? value : [];
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const isId = (value) => typeof value === "string" && ID.test(value);
const hash = (algorithm, value, length) => createHash(algorithm).update(value).digest("hex").slice(0, length);
const refFingerprint = (point) => hash("sha1", [point.reading, point.kind, point.subject].join("|"), 8);
function chatType(entry) {
  if (entry.type !== undefined) return entry.type;
  if (typeof entry.chat === "string") {
    if (entry.chat.startsWith("codex-")) return "codex-chat";
    if (entry.chat.startsWith("chatgpt-")) return "chatgpt-chat";
  }
  return "claude-chat";
}
const isChatPoint = (point) => CHAT_SOURCES.has(point.source?.type);
const chatKey = (entry) => JSON.stringify([chatType(entry), entry.chat]);
const turnKey = (entry) => JSON.stringify([chatType(entry), entry.chat, entry.turn]);
const byKey = (rows, key) => Map.groupBy(rows, key);
const byText = (left, right) => left < right ? -1 : left > right ? 1 : 0;
const unique = (values) => [...new Set(values)].sort(byText);
const stable = (item) => JSON.stringify(item);

function dateIsValid(date) {
  if (typeof date !== "string" || !DATE.test(date)) return false;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

function zoneIsValid(zone) {
  return typeof zone === "string" && ZONE.test(zone) && !/^[+-]14:(?!00)/.test(zone);
}

function timestamp(value) {
  const parts = typeof value === "string" && value.match(STAMP);
  return parts && dateIsValid(parts[1]) && zoneIsValid(parts[3]) ? Date.parse(value) : NaN;
}

function pointWindow(point, zone) {
  if (!dateIsValid(point.date) || (point.time !== undefined && !TIME.test(point.time))) return null;
  const earliest = Date.parse(point.date + "T" + (point.time ?? "00:00") + ":00" + zone);
  const latest = point.time ? earliest : earliest + 86_399_999;
  return [earliest, latest];
}

function spanIsValid(span, limit, text) {
  if (!Array.isArray(span) || span.length !== 2) return false;
  const [start, end] = span;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > limit) return false;
  const cutsPair = (offset) => /[\uD800-\uDBFF]/.test(text?.[offset - 1] ?? "") &&
    /[\uDC00-\uDFFF]/.test(text?.[offset] ?? "");
  return !cutsPair(start) && !cutsPair(end);
}

function schemaError() {
  throw new Error("invalid-input");
}

function indexRows(rows, kind, mark) {
  const groups = byKey(rows, (entry) => entry?.id);
  const index = new Map();
  for (const id of [...groups.keys()].filter(isId).sort(byText)) {
    const records = groups.get(id);
    if (records.length > 1) mark("duplicate-" + kind, id, records.length - 1);
    index.set(id, records.toSorted((left, right) => stable(left).localeCompare(stable(right)))[0]);
  }
  for (const [id, records] of groups) {
    if (!isId(id)) mark("invalid-" + kind + "-id", undefined, records.length);
  }
  return index;
}

function registerSourceIssues(data, points, utterances, missingInputs, mark) {
  const slots = byKey([...utterances.values()], turnKey);
  const conversational = byKey([...points.values()].filter(isChatPoint), (p) => turnKey(p.source));
  const lines = byKey(data.recordLines ?? [], (line) => hash("sha1", line, 12));
  const raw = indexRows(data.utteranceText ?? [], "source-text", mark);
  const fullPoints = indexRows(data.localPoints ?? [], "local-point", mark);
  const neighbors = byKey([...utterances.values()], chatKey);
  const pointSource = new Map();
  for (const id of raw.keys()) if (!utterances.has(id)) mark("source-text-unlisted", id);
  for (const id of fullPoints.keys()) if (!points.has(id)) mark("local-point-unlisted", id);

  for (const [id, utterance] of utterances) {
    const slot = turnKey(utterance);
    const assigned = conversational.get(slot) ?? [];
    const text = raw.get(id)?.text;
    const metadata = {
      source: id,
      points: assigned.toSorted((a, b) => (a.source.span?.[0] ?? 0) - (b.source.span?.[0] ?? 0) ||
        a.id.localeCompare(b.id)).map((p) => p.id),
    };
    const stats = { id, ...metadata, coverage: { unassigned: 0, overlapping: 0 } };
    pointSource.set(id, stats);
    const eligible = Number.isSafeInteger(utterance.chars) && utterance.chars >= 0 &&
      /^[a-f0-9]{16}$/.test(utterance.sha256 ?? "") && nonempty(utterance.chat) &&
      CHAT_SOURCES.has(chatType(utterance)) && Number.isSafeInteger(utterance.turn) && utterance.turn >= 0 && dateIsValid(utterance.date) &&
      (utterance.time === undefined || TIME.test(utterance.time));
    if (!eligible) {
      mark("invalid-utterance", id);
      continue;
    }
    if (utterance.dupOf !== undefined && !utterances.has(utterance.dupOf)) mark("missing-utterance-repeat", id);
    if (slots.get(slot).length > 1) mark("ambiguous-utterance-position", id);
    if (assigned.length !== utterance.points) mark("utterance-point-count", id);
    if (raw.has(id) && (typeof text !== "string" || text.length !== utterance.chars || hash("sha256", text, 16) !== utterance.sha256)) {
      mark("utterance-text-fingerprint", id);
    }
    const original = typeof text === "string" && text.length === utterance.chars &&
      hash("sha256", text, 16) === utterance.sha256 ? text : undefined;
    stats.originalChecked = original !== undefined;
    const spans = [...assigned.map((point) => [point.id, point.source.span]),
      ...asList(utterance.skipped).map((skipped) => [id, nonempty(skipped?.why) ? skipped.span : undefined])];
    const valid = spans.filter(([ref, span]) => {
      const okay = spanIsValid(span, utterance.chars, original);
      if (!okay) mark("invalid-source-span", ref);
      return okay;
    }).toSorted((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]);
    let end = 0;
    const affected = new Set();
    for (const [ref, [start, finish]] of valid) {
      stats.coverage.unassigned += Math.max(0, start - end);
      stats.coverage.overlapping += Math.max(0, Math.min(finish, end) - start);
      if (start < end) affected.add(ref);
      end = Math.max(end, finish);
    }
    stats.coverage.unassigned += utterance.chars - end;
    if (stats.coverage.unassigned > 0) mark("unassigned-utterance-span", id, stats.coverage.unassigned);
    if (stats.coverage.overlapping > 0) {
      mark("overlapping-utterance-span", id, stats.coverage.overlapping);
      for (const ref of affected) if (ref !== id) mark("overlapping-point-span", ref);
    }
    const conversation = neighbors.get(chatKey(utterance)).toSorted((a, b) => a.turn - b.turn || a.id.localeCompare(b.id));
    const i = conversation.indexOf(utterance);
    stats.previous = conversation[i - 1]?.id ?? null;
    stats.next = conversation[i + 1]?.id ?? null;
  }

  for (const [id, p] of points) {
    if (!SPEAKERS.has(p.speaker)) mark("unknown-speaker", id);
    const source = p.source;
    if (isChatPoint(p)) {
      const candidates = slots.get(turnKey(source)) ?? [];
      const [u] = candidates;
      if (candidates.length !== 1) {
        mark(candidates.length ? "ambiguous-utterance" : "missing-utterance", id);
        continue;
      }
      pointSource.set(id, { utterance: u.id });
      if (u.sha256 !== source.utterance) mark("point-source-fingerprint", id);
      if (u.date !== p.date || (u.time !== undefined && p.time !== undefined && u.time !== p.time)) mark("point-source-date", id);
      if (!spanIsValid(source.span, u.chars)) mark("invalid-source-span", id);
      if (raw.has(u.id) && !pointSource.get(u.id).originalChecked) mark("utterance-text-fingerprint", id);
      const expected = pointSource.get(u.id).originalChecked ? raw.get(u.id).text.slice(...asList(source.span)) : undefined;
      const local = fullPoints.get(id);
      if (local && (turnKey(local.source ?? {}) !== turnKey(source) ||
        !isDeepStrictEqual(local.source?.span, source.span) || local.source?.utterance !== source.utterance ||
        !nonempty(local.quote) || local.quote.length !== source.span?.[1] - source.span?.[0] ||
        (expected !== undefined && local.quote !== expected))) mark("local-point-mismatch", id);
      if (p.quote !== null && p.quote !== undefined &&
        (typeof p.quote !== "string" || p.quote.length !== source.span?.[1] - source.span?.[0] ||
          (expected !== undefined && p.quote !== expected))) mark("point-quote-mismatch", id);
      if (pointSource.get(u.id).coverage.overlapping) mark("ambiguous-point-span", id);
    } else if (source?.type === "record" && source.file === RECORD) {
      const candidates = unique(lines.get(source.line) ?? []);
      if (candidates.length !== 1) mark(candidates.length ? "ambiguous-record-line" : "missing-record-line", id);
      const line = candidates[0];
      if (line !== undefined && (!spanIsValid(source.span, line.length, line) ||
        (p.quote !== null && p.quote !== undefined && p.quote !== line.slice(...source.span)))) mark("record-span-mismatch", id);
    } else {
      mark("unknown-source", id);
    }
  }

  if (missingInputs.includes("record")) mark("missing-record-input");
  return pointSource;
}

function factChecks(claim, proposal, facts, asOf) {
  const missingFacts = [];
  const falseFacts = [];
  const verifiedFacts = [];
  for (const fact of claim.requiresFacts ?? []) {
    const needs = typeof fact === "string" ? { id: fact, revision: claim.revision ?? proposal.revision,
      environment: claim.environment ?? proposal.environment } : fact;
    const rows = facts.get(needs.id) ?? [];
    const [observation] = rows;
    const time = timestamp(observation?.observedAt);
    const expiry = observation?.validUntil === undefined ? Infinity : timestamp(observation.validUntil);
    if (rows.length !== 1 || !nonempty(needs.revision) || !nonempty(needs.environment) ||
      needs.revision !== observation?.revision || needs.environment !== observation?.environment ||
      !Number.isFinite(time) || time > asOf || !(asOf <= expiry) || !nonempty(observation.procedure) ||
      !nonempty(observation.evidence) || !Object.hasOwn(observation, "expected") || !Object.hasOwn(observation, "actual") ||
      (Object.hasOwn(needs, "expected") && !isDeepStrictEqual(needs.expected, observation.expected))) {
      missingFacts.push(needs.id);
    } else if (isDeepStrictEqual(observation.expected, observation.actual)) {
      verifiedFacts.push(needs.id);
    } else {
      falseFacts.push(needs.id);
    }
  }
  return { missingFacts: unique(missingFacts), falseFacts: unique(falseFacts), verifiedFacts: unique(verifiedFacts) };
}

function validateProposal(proposal, review, zone) {
  if (!isId(proposal?.id) || review?.id !== proposal.id || !Number.isFinite(timestamp(proposal.asOf)) ||
    !zoneIsValid(zone) || !Array.isArray(proposal.claims) || !proposal.claims.length ||
    !Array.isArray(review.matches) || !Array.isArray(review.facts)) schemaError();
  const claims = new Set();
  for (const claim of proposal.claims) {
    if (!isId(claim?.id) || claims.has(claim.id) || !isId(claim.subject) || !nonempty(claim.scope) ||
      !nonempty(claim.key) || !Object.hasOwn(claim, "value") ||
      (claim.requiresFacts !== undefined && !Array.isArray(claim.requiresFacts))) schemaError();
    for (const fact of claim.requiresFacts ?? []) if (!isId(typeof fact === "string" ? fact : fact?.id)) schemaError();
    claims.add(claim.id);
  }
  for (const match of review.matches) {
    if (!claims.has(match?.claim) || !isId(match.ref) || !RELATIONS.has(match.relation) || !nonempty(match.why) ||
      (match.scope !== undefined && !nonempty(match.scope))) schemaError();
  }
  for (const fact of review.facts) if (!isId(fact?.id)) schemaError();
}

function orderOf(newer, older, windows) {
  const [newStart, newEnd] = windows.get(newer.id) ?? [];
  const [oldStart, oldEnd] = windows.get(older.id) ?? [];
  if (newStart > oldEnd) return 1;
  if (newEnd < oldStart) return -1;
  if (isChatPoint(newer) && isChatPoint(older) && chatKey(newer.source) === chatKey(older.source)) {
    return Math.sign((newer.source.turn - older.source.turn) ||
      (newer.source.span?.[0] - older.source.span?.[0]));
  }
  return 0;
}

function followRepeats(points, repeat, mark) {
  const canonical = new Map();
  for (const id of points.keys()) {
    const chain = new Set();
    let current = id;
    while (repeat.has(current) && !chain.has(current) && points.has(current)) {
      chain.add(current);
      current = repeat.get(current);
    }
    if (chain.has(current) || !points.has(current)) {
      for (const ref of chain) mark(chain.has(current) ? "repeat-cycle" : "missing-repeat", ref);
    } else {
      canonical.set(id, current);
    }
  }
  return canonical;
}

function timelineIndex(rows) {
  const ids = byKey(rows, (t) => t?.id);
  const sources = byKey(rows, (t) => JSON.stringify([t?.source?.file, t?.source?.key]));
  return (ref) => typeof ref === "string" ? ids.get(ref) ?? [] :
    sources.get(JSON.stringify([ref?.file, ref?.key])) ?? [];
}

function buildCatalog(data, zone) {
  const issues = new Map();
  const pointIssues = new Map();
  const mark = (code, id, count = 1) => {
    if (!issues.has(code)) issues.set(code, { code, count: 0, refs: new Set() });
    const issue = issues.get(code);
    issue.count += count;
    if (id !== undefined) {
      issue.refs.add(id);
      if (!pointIssues.has(id)) pointIssues.set(id, new Set());
      pointIssues.get(id).add(code);
    }
  };
  const missingInputs = asList(data.missingInputs);
  const points = indexRows(asList(data.points), "point", mark);
  const utterances = indexRows(asList(data.utterances), "utterance", mark);
  const requirements = indexRows(asList(data.requirements), "requirement", mark);
  const source = registerSourceIssues(data, points, utterances, missingInputs, mark);
  const windows = new Map();
  const timeline = timelineIndex(asList(data.timeline));
  const correctionKeys = new Set();
  const corrections = [];
  const relations = [];
  const repeat = new Map();
  const addCorrection = (from, to) => {
    const key = JSON.stringify([from, to]);
    if (!correctionKeys.has(key)) corrections.push({ from, to });
    correctionKeys.add(key);
  };
  const destinations = new Map([...points.keys()].map((id) => [id, new Set()]));
  const dispositions = new Map();
  if (!points.size) mark("empty-corpus");
  const repeatReferences = new Map();
  for (const [id, point] of points) {
    const window = pointWindow(point, zone);
    if (!window) mark("invalid-point-date", id);
    windows.set(id, window);
    if (point.dupOf !== undefined) repeat.set(id, point.dupOf);
    if (isId(point.answersTo) && point.answersTo.startsWith("P-")) {
      if (points.has(point.answersTo)) relations.push({ from: id, to: point.answersTo, type: "answer" });
      else mark("missing-answer-point", id);
    }
  }
  for (const row of asList(data.dispositions)) {
    if (!points.has(row?.point)) {
      mark("missing-disposition-point");
      continue;
    }
    if (!["置き換え", "採らない", "対象外", "記録だけ", "保留"].includes(row.state)) {
      mark("invalid-disposition", row.point);
      continue;
    }
    destinations.get(row.point).add("disposition");
    if (row.state === "置き換え") {
      if (points.has(row.by)) addCorrection(row.by, row.point);
      else mark("missing-correction-point", row.point);
      continue;
    }
    if (!dispositions.has(row.point)) dispositions.set(row.point, new Set());
    dispositions.get(row.point).add(row.state);
  }
  for (const row of asList(data.links)) {
    if (!points.has(row?.from) || !points.has(row?.to)) {
      mark("missing-link-point", points.has(row?.from) ? row.from : points.has(row?.to) ? row.to : undefined);
      continue;
    }
    switch (row.type) {
      case "置き換える": addCorrection(row.from, row.to); break;
      case "くり返す":
        if (!repeatReferences.has(row.from)) repeatReferences.set(row.from, new Set());
        repeatReferences.get(row.from).add(row.to);
        relations.push({ from: row.from, to: row.to, type: "repeat" });
        break;
      case "ぶつかる": relations.push({ from: row.from, to: row.to, type: "conflict" }); break;
      case "答える": relations.push({ from: row.from, to: row.to, type: "answer" }); break;
      case "広げる": relations.push({ from: row.from, to: row.to, type: "broaden" }); break;
      case "狭める": relations.push({ from: row.from, to: row.to, type: "narrow" }); break;
      default: mark("invalid-link", row.from);
    }
  }
  for (const [from, targets] of repeatReferences) {
    if (repeat.has(from)) continue;
    if (targets.size === 1) repeat.set(from, targets.values().next().value);
    else mark("ambiguous-repeat", from);
  }
  for (const { from, to } of corrections) {
    destinations.get(to).add("correction");
    relations.push({ from, to, type: "correction" });
  }
  const canonical = followRepeats(points, repeat, mark);
  for (const [id, requirement] of requirements) {
    if (!Array.isArray(requirement.cites) || (!requirement.cites.length && requirement.origin !== "Claudeの案")) {
      mark("empty-requirement-citations", id);
    }
    for (const citation of asList(requirement.cites)) {
      const point = points.get(citation?.point);
      if (!point) mark("missing-requirement-citation", id);
      else {
        destinations.get(point.id).add("requirement");
        if (citation.fp !== refFingerprint(point)) mark("citation-fingerprint-mismatch", id);
      }
    }
    for (const ref of asList(requirement.timeline)) {
      const matches = timeline(ref);
      if (matches.length !== 1) mark(matches.length ? "ambiguous-timeline-source" : "missing-timeline-source", id);
    }
  }
  for (const [id, point] of points) {
    if (PRECEDENTS.has(point.kind) && canonical.get(id) === id && !destinations.get(id).size) {
      mark("precedent-without-destination", id);
    }
  }
  const relatedDecisions = new Map();
  for (const { from, to, type } of relations) {
    if (type !== "correction" && type !== "conflict") continue;
    if (!relatedDecisions.has(from)) relatedDecisions.set(from, new Set());
    if (!relatedDecisions.has(to)) relatedDecisions.set(to, new Set());
    relatedDecisions.get(from).add(to);
    relatedDecisions.get(to).add(from);
  }
  return { issues, pointIssues, points, utterances, source, windows, canonical, repeat, requirements, corrections, relations,
    relatedDecisions, dispositions, missingInputs };
}

function classifyClaim(claim, matches, proposal, facts, catalog, completeness) {
  const { points, pointIssues, canonical, repeat, windows, requirements, corrections, relations, relatedDecisions, dispositions } = catalog;
  const cutoff = timestamp(proposal.asOf);
  const dateState = (id) => {
    const window = windows.get(id);
    if (!window) return "uncertain";
    if (window[0] > cutoff) return "future";
    return window[1] > cutoff ? "uncertain" : "active";
  };
  const applicable = new Set([...points.values()].filter((p) => p.subject === claim.subject).map((p) => p.id));
  const excluded = new Set();
  const included = new Set();
  const candidates = new Map();
  const badRefs = new Map();
  const addCandidate = (pointId, relation, ref) => {
    if (!candidates.has(pointId)) candidates.set(pointId, []);
    candidates.get(pointId).push({ relation, ref });
    applicable.add(pointId);
  };
  const flag = (ref, reason) => {
    if (!badRefs.has(ref)) badRefs.set(ref, new Set());
    badRefs.get(ref).add(reason);
  };
  const requirementMatches = [];
  for (const match of matches) {
    const p = points.get(match.ref);
    const r = requirements.get(match.ref);
    const inScope = (match.scope === undefined || match.scope === claim.scope) && match.relation !== "out-of-scope";
    if (!p && !r) {
      if (inScope) flag(match.ref, "unknown-evidence");
      continue;
    }
    const targets = p ? [p.id] : asList(r.cites).map((citation) => citation?.point).filter((id) => points.has(id));
    if (!inScope) {
      for (const id of targets) excluded.add(id);
      continue;
    }
    for (const id of targets) included.add(id);
    if (r) {
      requirementMatches.push({ match, requirement: r, targets });
      for (const target of targets) applicable.add(target);
    } else addCandidate(p.id, match.relation, p.id);
  }

  const outside = (id) => (excluded.has(id) && !included.has(id)) || dispositions.get(id)?.has("対象外");
  const pending = [...included];
  const visited = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (visited.has(id) || outside(id) || dateState(id) === "future") continue;
    visited.add(id);
    applicable.add(id);
    const repeatedPoint = repeat.get(id);
    if (points.has(repeatedPoint)) pending.push(repeatedPoint);
    for (const related of relatedDecisions.get(id) ?? []) pending.push(related);
  }
  const binding = (id) => {
    const point = points.get(id);
    const states = dispositions.get(id);
    return DECISIONS.has(point.kind) && !states?.has("保留") && !states?.has("記録だけ") &&
      !states?.has("対象外") && (!states?.has("採らない") || point.kind === "却下");
  };
  const activeEdges = corrections.filter(({ from, to }) => applicable.has(from) && applicable.has(to) &&
    !outside(from) && !outside(to) && dateState(from) !== "future" && dateState(to) !== "future");
  const incoming = byKey(activeEdges, ({ to }) => to);
  const outgoing = byKey(activeEdges, ({ from }) => from);
  const cyclic = (edge) => {
    const visited = new Set();
    const todo = [edge.to];
    while (todo.length) {
      const id = todo.pop();
      if (id === edge.from) return true;
      if (visited.has(id)) continue;
      visited.add(id);
      for (const link of outgoing.get(id) ?? []) todo.push(link.to);
    }
    return false;
  };
  const replaced = new Set();
  const linkedUnresolved = new Set();
  for (const { from, to } of activeEdges) {
    const newer = points.get(from);
    const older = points.get(to);
    const direction = orderOf(newer, older, windows);
    const cycle = cyclic({ from, to });
    const strong = binding(from) && SPEAKERS.has(newer.speaker) &&
      !(newer.speaker === "V2" && older.speaker === "N");
    if (cycle || !strong || direction !== 1 || dateState(from) !== "active" ||
      newer.subject !== older.subject || pointIssues.has(from) || newer.private) {
      const reason = cycle ? "correction-cycle" : "correction-unresolved";
      linkedUnresolved.add(from);
      linkedUnresolved.add(to);
      flag(from, reason);
      flag(to, reason);
    } else replaced.add(to);
  }

  for (const link of relations) {
    if (link.type !== "conflict" || [link.from, link.to].some((id) => !applicable.has(id) ||
      outside(id) || replaced.has(id) || dateState(id) === "future")) continue;
    linkedUnresolved.add(link.from);
    linkedUnresolved.add(link.to);
    flag(link.from, "unresolved-conflict");
    flag(link.to, "unresolved-conflict");
  }

  for (const { match, requirement, targets } of requirementMatches) {
    if (targets.length > 0 && targets.every((id) => dateState(id) === "future")) continue;
    const problems = new Set(pointIssues.get(requirement.id));
    for (const id of targets) {
      if (dateState(id) !== "active" || linkedUnresolved.has(id) || pointIssues.has(id)) problems.add("unchecked-citation");
      if (replaced.has(id) && (incoming.get(id) ?? []).some(({ from }) => !targets.includes(from))) problems.add("superseded-citation");
    }
    if (problems.size) {
      for (const reason of problems) flag(requirement.id, reason);
      for (const id of targets) addCandidate(id, "unresolved", requirement.id);
      continue;
    }
    const authoritative = requirement.origin === "本人" && targets.some((id) => binding(id) &&
      !points.get(id).private && !replaced.has(id) && !outside(id));
    if (requirement.origin === "本人" && !authoritative &&
      (match.relation === "support" || match.relation === "opposition")) flag(requirement.id, "no-binding-citation");
    const relation = authoritative || match.relation === "unresolved" ? match.relation : "context";
    for (const id of targets) {
      const role = DECISIONS.has(points.get(id).kind) ? relation : relation === "unresolved" ? "unresolved" : "context";
      addCandidate(id, role, requirement.id);
    }
  }

  const consistent = (roles) => !roles.has("unresolved") && !(roles.has("support") && roles.has("opposition"));
  const readings = new Map([...candidates].map(([id, options]) => [id, new Set(options.map(({ relation }) => relation))]));
  const canTransfer = (id, role) => !outside(id) && dateState(id) === "active" && !pointIssues.has(id) &&
    !points.get(id).private && !replaced.has(id) && !linkedUnresolved.has(id) &&
    binding(id) && !(role === "support" && dispositions.get(id)?.has("採らない")) &&
    consistent(readings.get(id) ?? new Set());
  const repeatCandidates = [...candidates.keys()].filter((id) => canonical.get(id) !== id);
  for (const id of repeatCandidates) {
    const original = canonical.get(id);
    if (!original) continue;
    for (const { relation, ref } of candidates.get(id)) {
      if (relation !== "support" && relation !== "opposition") continue;
      let current = id;
      while (canTransfer(current, relation) && points.get(current).subject === points.get(id).subject) {
        if (current === original) {
          addCandidate(original, relation, ref === id ? original : ref);
          break;
        }
        current = repeat.get(current);
      }
    }
  }

  const classes = Object.fromEntries(CLASSES.map((key) => [key, []]));
  const evidence = { support: new Set(), opposition: new Set(), context: new Set() };
  const classify = (id, point) => {
    if (dateState(id) === "future") return "future";
    const states = dispositions.get(id);
    const options = candidates.get(id) ?? [];
    if (states?.has("対象外") && options.some(({ relation }) => relation === "support" || relation === "opposition")) {
      flag(id, "disposition-out-of-scope");
    }
    if (!applicable.has(id) || outside(id)) return "out-of-scope";
    if (linkedUnresolved.has(id) || pointIssues.has(id) || dateState(id) !== "active" || !canonical.has(id)) {
      for (const code of pointIssues.get(id) ?? []) flag(id, code);
      if (dateState(id) !== "active") flag(id, "date-unconfirmed");
      return "unresolved";
    }
    if (replaced.has(id)) return "superseded";
    if (point.private) {
      flag(id, "private-point");
      return "unresolved";
    }
    const roles = new Set(options.map(({ relation }) => relation));
    if (states?.has("保留")) {
      flag(id, "disposition-held");
      return "unresolved";
    }
    if (states?.has("記録だけ") || (states?.has("採らない") && (point.kind !== "却下" || roles.has("support")))) {
      for (const { ref } of options) evidence.context.add(ref);
      if (roles.has("support") || roles.has("opposition")) flag(id, "disposition-context-only");
      return "context";
    }
    if (!consistent(roles)) {
      flag(id, roles.size > 1 ? "inconsistent-reading" : "unresolved-reading");
      return "unresolved";
    }
    if (canonical.get(id) !== id) return "context";
    if (!options.length) {
      if (PRECEDENTS.has(point.kind) || point.kind === "未決") {
        flag(id, "unreviewed-point");
        return "unresolved";
      }
      return "context";
    }
    const role = roles.has("opposition") ? "opposition" : roles.has("support") ? "support" : "context";
    if (role !== "context" && !DECISIONS.has(point.kind)) {
      for (const { ref } of options) evidence.context.add(ref);
      return "context";
    }
    for (const { relation, ref } of options) evidence[relation].add(ref);
    return role;
  };

  for (const [id, point] of points) classes[classify(id, point)].push(id);
  const unresolved = [...badRefs].map(([ref, reasons]) => ({ ref, reasons: unique(reasons) }))
    .toSorted((a, b) => a.ref.localeCompare(b.ref));
  const { missingFacts, verifiedFacts, falseFacts } = factChecks(claim, proposal, facts, cutoff);
  const support = unique(evidence.support);
  const opposition = unique(evidence.opposition);
  const context = unique(evidence.context);
  let status = "uncovered";
  if (opposition.length || falseFacts.length) status = "conflict";
  else if (!completeness || unresolved.length || missingFacts.length || classes.unresolved.length) status = "review";
  else if (support.length) status = "supported";
  return { id: claim.id, status, support, opposition, context, unresolved, missingFacts, verifiedFacts, falseFacts,
    classification: classes, counts: Object.fromEntries(CLASSES.map((key) => [key, classes[key].length])) };
}

export function deliberate(proposal, review, data, { timezone = "+09:00" } = {}) {
  validateProposal(proposal, review, timezone);
  const catalog = buildCatalog(data, timezone);
  const reviewed = byKey(review.matches, (match) => match.claim);
  const facts = byKey(review.facts, (fact) => fact.id);
  const issueList = [...catalog.issues.values()].map(({ code, count, refs }) => ({ code, count, refs: unique(refs) }))
    .toSorted((a, b) => a.code.localeCompare(b.code));
  const utteranceRecords = [...catalog.utterances.keys()].map((id) => catalog.source.get(id));
  const originalChecked = utteranceRecords.filter((u) => u.originalChecked).length;
  const incompleteIssues = issueList.filter(({ code }) => ![
    "citation-fingerprint-mismatch", "empty-requirement-citations", "missing-requirement-citation",
    "ambiguous-timeline-source", "missing-timeline-source",
  ].includes(code));
  const corpusComplete = !catalog.missingInputs.length && !incompleteIssues.length;
  const claims = proposal.claims.toSorted((a, b) => a.id.localeCompare(b.id)).map((claim) =>
    classifyClaim(claim, reviewed.get(claim.id) ?? [], proposal, facts, catalog, corpusComplete));
  const refs = [...catalog.points.keys()].map((id) => {
    const point = catalog.points.get(id);
    const source = catalog.source.get(id);
    const span = point.source?.span;
    const position = Array.isArray(span) && span.length === 2 && span.every(Number.isSafeInteger) ? { span } : {};
    const record = point.source?.type === "record" && /^[a-f0-9]{12}$/.test(point.source.line ?? "") ?
      { recordLine: point.source.line } : {};
    return { id, ...source, ...position, ...record, canonical: catalog.canonical.get(id) ?? null,
      claims: claims.map((claim) => claim.id) };
  });
  const turnout = {
    utterances: catalog.utterances.size,
    points: catalog.points.size,
    requirements: catalog.requirements.size,
    timeline: asList(data.timeline).length,
    originalChecked,
    unverifiedOriginals: catalog.utterances.size - originalChecked,
    sourceGaps: utteranceRecords.reduce((n, u) => n + u.coverage.unassigned, 0),
    sourceOverlaps: utteranceRecords.reduce((n, u) => n + u.coverage.overlapping, 0),
  };
  const relations = catalog.relations.toSorted((a, b) => stable(a).localeCompare(stable(b)));
  const citations = [...catalog.requirements.values()].map((r) => ({
    id: r.id, points: unique(asList(r.cites).map((c) => c?.point).filter((id) => catalog.points.has(id))),
  }));
  const fullyChecked = corpusComplete && !issueList.length && originalChecked === catalog.utterances.size &&
    claims.every((claim) => !claim.unresolved.length && !claim.missingFacts.length && !claim.counts.unresolved);
  return { id: proposal.id, asOf: proposal.asOf, timezone, authorized: false, fullyChecked,
    manifest: turnout, missingInputs: unique(catalog.missingInputs), issues: issueList,
    claims, utterances: utteranceRecords, references: refs, relations, citations };
}

function jsonLines(contents) {
  return contents.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
}

const fileIdentity = (entry) => String(entry.dev) + ":" + String(entry.ino);

function openFile(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!stat.isFile()) throw new Error("unreadable-input");
    return { contents: fs.readFileSync(fd, "utf8"), identity: fileIdentity(stat) };
  } finally {
    fs.closeSync(fd);
  }
}

function gitBoundary(directory) {
  for (let current = directory; ; current = path.dirname(current)) {
    if (path.basename(current) === ".git" ||
      (statOrMissing(path.join(current, "HEAD")) && statOrMissing(path.join(current, "objects")) &&
        statOrMissing(path.join(current, "refs")))) return { directory: current, workTree: false };
    if (statOrMissing(path.join(current, ".git"))) return { directory: current, workTree: true };
    if (current === path.dirname(current)) return null;
  }
}

function checkOriginalLocation(filename) {
  const boundary = gitBoundary(path.dirname(filename));
  if (!boundary) return;
  const relative = path.relative(boundary.directory, filename);
  if (!boundary.workTree || !relative.startsWith(["data", "precedents", "local", ""].join(path.sep))) {
    throw new Error("unsafe-original-input");
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const ignored = spawnSync("git", ["-C", boundary.directory, "check-ignore", "-q", "--", relative], { env, stdio: "ignore" });
  if (ignored.status !== 0) throw new Error("unsafe-original-input");
}

function loadCatalog(directory, options) {
  const root = fs.realpathSync(directory);
  const data = { missingInputs: [] };
  const versions = {};
  const inputs = { paths: new Set(), identities: new Set() };
  const read = (label, file, parse, optional, original = false) => {
    const absolute = path.resolve(root, file);
    let real;
    try {
      real = fs.realpathSync(absolute);
    } catch (error) {
      if (error.code !== "ENOENT" || !optional) throw error;
      data.missingInputs.push(label);
      return undefined;
    }
    if (real !== absolute) throw new Error("linked-input");
    if (original) checkOriginalLocation(real);
    const { contents, identity } = openFile(real);
    inputs.paths.add(real);
    inputs.identities.add(identity);
    versions[label] = hash("sha256", contents, 64);
    return parse(contents);
  };
  for (const [name, location] of Object.entries(DATA_FILES)) data[name] = read(name, location, jsonLines, true) ?? [];
  data.recordLines = read("record", RECORD, (contents) => contents.split(/\r?\n/), true) ?? [];
  const timeline = read("timeline", TIMELINE, JSON.parse, true);
  if (timeline && !Array.isArray(timeline.points)) schemaError();
  data.timeline = timeline?.points ?? [];
  if (options["--utterance-text"]) data.utteranceText = read("utterance-text", options["--utterance-text"], jsonLines, false, true);
  if (options["--local-points"]) data.localPoints = read("local-points", options["--local-points"], jsonLines, false, true);
  const proposal = read("proposal", options["--proposal"], JSON.parse, false);
  const review = read("review", options["--review"], JSON.parse, false);
  return { data, versions, inputs, proposal, review };
}

function statOrMissing(filename, options) {
  try {
    return fs.lstatSync(filename, options);
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function writeReport(target, report, inputs) {
  const file = path.resolve(target);
  const directory = path.dirname(file);
  if (fs.realpathSync(directory) !== directory || inputs.paths.has(file) || gitBoundary(directory)) throw new Error("unsafe-output");
  const directoryStat = fs.lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.uid !== process.getuid() ||
    (directoryStat.mode & 0o777) !== 0o700) throw new Error("unsafe-output");
  const originalDirectory = process.cwd();
  process.chdir(directory);
  const basename = path.basename(file);
  const reportTarget = () => {
    const stat = statOrMissing(basename, { bigint: true });
    if (!stat) return undefined;
    const identity = fileIdentity(stat);
    if (!stat.isFile() || stat.uid !== BigInt(process.getuid()) || stat.nlink !== 1n ||
      (stat.mode & 0o777n) !== 0o600n || inputs.identities.has(identity)) throw new Error("unsafe-output");
    return identity;
  };
  const temp = ".statement-precedents-" + randomUUID();
  let created = false;
  try {
    const current = fs.statSync(".");
    if (current.dev !== directoryStat.dev || current.ino !== directoryStat.ino) throw new Error("unsafe-output");
    const previous = reportTarget();
    const output = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
    created = true;
    try {
      fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
      fs.fsyncSync(output);
    } finally {
      fs.closeSync(output);
    }
    if (reportTarget() !== previous) throw new Error("unsafe-output");
    fs.renameSync(temp, basename);
    created = false;
  } finally {
    if (created) fs.unlinkSync(temp);
    process.chdir(originalDirectory);
  }
}

const USAGE = "node scripts/statement-precedents.mjs --source DIR --proposal FILE --review FILE --output FILE [--timezone +09:00] [--utterance-text FILE] [--local-points FILE]";
const REQUIRED = ["--source", "--proposal", "--review", "--output"];
const ALLOWED = new Set([...REQUIRED, "--timezone", "--utterance-text", "--local-points"]);
const ERRORS = new Set(["invalid-input", "unreadable-input", "linked-input", "unsafe-original-input", "unsafe-output"]);

function cli(args) {
  if (args.length === 1 && args[0] === "--help") {
    process.stdout.write(USAGE + "\n");
    return;
  }
  const options = Object.create(null);
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!ALLOWED.has(key) || options[key] || !args[i + 1] || args[i + 1].startsWith("--")) schemaError();
    options[key] = args[i + 1];
  }
  if (!REQUIRED.every((key) => options[key])) schemaError();
  for (const key of [...REQUIRED, "--utterance-text", "--local-points"]) {
    if (options[key]) options[key] = path.resolve(options[key]);
  }
  const { data, versions, inputs, proposal, review } = loadCatalog(options["--source"], options);
  const report = deliberate(proposal, review, data, { timezone: options["--timezone"] });
  writeReport(options["--output"], { ...report, receipt: {
    rules: "statement-precedents-v1", inputs: versions,
    reviewer: isId(review.reviewer) ? review.reviewer : null,
  } }, inputs);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    cli(process.argv.slice(2));
  } catch (error) {
    const code = ERRORS.has(error.message) ? error.message : error instanceof SyntaxError ? "invalid-input" : "io-failure";
    process.stderr.write("statement-precedents: " + code + "\n");
    process.exitCode = 1;
  }
}
