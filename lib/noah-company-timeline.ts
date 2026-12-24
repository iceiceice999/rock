import type { NoahFeedEntry } from './noah-feed.ts';
import type { ServiceCombination } from './noah-combinations.ts';
import type { NoahAskItem } from './noah-ask-view.ts';
import { noahWorkHref, noahWorkState } from './noah-work-view.ts';
import { noahOperationLabel } from './noah-operation-labels.ts';

export type CompanySource = 'public' | 'mine' | 'eve';
type Stage = 'release' | 'catalog' | 'pending' | 'returned' | 'attention' | 'checked' | 'accepted' | 'draft';
type Role = { role: string; attempts: number };
export type CompanyEvent = {
  key: string; company: string; name: string; at: number;
  stage: Stage; label: string; text: string; href?: string;
  roles?: Role[]; replay?: boolean;
};

const validTime = (at: number) => Number.isSafeInteger(at) && at > 0 && at <= 8640000000000000;
const present = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

export function publicCompanies(entries: NoahFeedEntry[], catalog: ServiceCombination[]): CompanyEvent[] {
  const rows: CompanyEvent[] = [];
  for (const item of entries) {
    if (!item?.isAgent || !validTime(item.publishedAt) || !present(item.toolId) ||
      !present(item.name) || !present(item.packageKey) || !present(item.version)) continue;
    rows.push({
      key: 'release:' + item.packageKey, company: 'release:' + item.toolId, name: item.name,
      at: item.publishedAt, stage: 'release', label: '公開版', text: item.version,
      href: '/noah?package=' + encodeURIComponent(item.packageKey),
    });
  }
  for (const item of catalog) {
    const at = Date.parse(item?.checkedAt);
    if (!validTime(at) || !present(item.id) || !present(item.title) ||
      !['ready', 'preparing'].includes(item.state)) continue;
    rows.push({
      key: 'catalog:' + item.id, company: 'catalog:' + item.id, name: item.title, at,
      stage: 'catalog', label: item.state === 'ready' ? '準備票を作成できます' : '準備中',
      text: present(item.summary) ? item.summary : '', href: '/noah?revenueAgent=' + encodeURIComponent(item.id),
    });
  }
  return rows;
}

// Only the signed-in owner's list can supply work. An answer is not a passed review.
export function myCompanies(asks: NoahAskItem[], cards: {id:string; feedbackId?:string; name:string}[] = []): CompanyEvent[] {
  const names = new Map<string,string>();
  for (const card of cards) {
    names.set(card.id,card.name);
    if (card.feedbackId) names.set(card.feedbackId,card.name);
  }
  const rows: CompanyEvent[] = [];
  for (const ask of asks) {
    // A revenue ledger entry is not another request or an agent response.
    if (!ask || ask.mode === 'revenue' || !present(ask.id) || !validTime(ask.updatedAt)) continue;
    const identity = ask.agentId || ask.connectionId || ask.id;
    const company = (['agent', 'form'].includes(ask.mode) ? 'connection' : ask.mode) + ':' + identity;
    const returned = ask.state === 'succeeded' && !ask.delivery;
    const waiting = ['queued', 'running'].includes(ask.state) && !ask.stopRequested && !ask.delivery;
    const label = ask.state === 'your_turn' ? '確認待ち' : ask.state === 'limit' ? '上限に到達' : noahWorkState(ask);
    rows.push({
      key: 'work:' + (ask.workId || ask.id), company, at: ask.updatedAt,
      name: names.get(identity) || ask.host || identity, stage: returned ? 'returned' : waiting ? 'pending' : 'attention',
      label, text: ask.tool ? noahOperationLabel(ask.tool) : '', href: noahWorkHref(ask.id),
    });
  }
  return rows;
}

const phases: Record<string, [Stage, string]> = {
  draft: ['draft', '計画の承認待ち'], ready: ['pending', '準備完了'], executing: ['pending', '作業中'],
  reviewing: ['pending', '検査中'], retry_pending: ['pending', '再試行待ち'], paused: ['attention', '一時停止'],
  handoff: ['attention', '要確認'], awaiting_owner_acceptance: ['checked', '機械検査済み・本人確認待ち'],
  accepted: ['accepted', '本人受入済み'],
};

// Imported reports are private, untrusted text. Never accept a URL, HTML or a command from a file.
export function eveCompanies(input: string): CompanyEvent[] {
  const data = JSON.parse(input);
  if (data?.schema !== 'eve-company/1' || !Array.isArray(data.jobs) || !data.jobs.length || data.jobs.length > 100)
    throw Error('Eveの記録を確認してください。');
  return data.jobs.map((job: Record<string, unknown>): CompanyEvent => {
    if (!job || !present(job.id) || !/^[a-f0-9]{64}$/.test(job.id) ||
      !present(job.company) || job.company.length > 100 || !present(job.at) || !validTime(Date.parse(job.at)) ||
      !present(job.phase) || !Object.hasOwn(phases, job.phase) || typeof job.replay !== 'boolean' ||
      !Array.isArray(job.roles) || !job.roles.length || job.roles.length > 100 ||
      !job.roles.every(r => present(r?.role) && r.role.length <= 1000 && Number.isSafeInteger(r.attempts) && r.attempts >= 0 && r.attempts <= 1000))
      throw Error('依頼の形式を確認してください。');
    const [stage,label] = phases[job.phase];
    const final = stage === 'checked' || stage === 'accepted';
    if (final && !present(job.output)) throw Error('成果がありません。');
    return {
      key: 'eve:' + job.id, company: 'eve:' + job.company, name: job.company,
      at: Date.parse(job.at), stage, label, replay: job.replay, text: final ? String(job.output) : '',
      roles: job.roles.map(({role,attempts}) => ({role,attempts})),
    };
  });
}

export function companyTimeline(rows: CompanyEvent[]) {
  const unique = new Map<string, CompanyEvent>();
  for (const row of rows) {
    const old = unique.get(row.key);
    if (!old || old.at < row.at) unique.set(row.key,row);
  }
  return [...unique.values()].sort((a,b) => b.at - a.at || a.key.localeCompare(b.key));
}

export function measuredRows(rows: CompanyEvent[]) {
  return rows.filter(r => !r.replay && r.stage !== 'draft');
}

export function companyStats(rows: CompanyEvent[], source: CompanySource): [string,number][] {
  const live = measuredRows(rows);
  const count = (...stages: Stage[]) => live.filter(r => stages.includes(r.stage)).length;
  if (source === 'public') return [
    ['会社', new Set(rows.map(row => row.company)).size], ['公開版', count('release')], ['掲載情報', count('catalog')],
  ];
  return source === 'mine'
    ? [['依頼',live.length],['応答あり',count('returned')],['進行中',count('pending')],['要確認',count('attention')]]
    : [['依頼',live.length],['検査済み',count('checked','accepted')],['本人受入',count('accepted')],['未検査・保留',count('pending','attention')]];
}
