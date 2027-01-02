import { emptyCash, readCash, validateCashBook } from './eve-creator-cash.ts';
import { assignEditor } from './eve-creator-operator.ts';
import { advanceEdition, advice, blankWork, chooseRoutes, channels, goals, media, type Work, type Edition, type Channel, type Stats } from './eve-creator-routing.ts';

export type RecordBook = { draft: Work; editions: Edition[] };
export function emptyBook(): RecordBook { return { draft: blankWork(), editions: [] }; }
export function serializeBook(book: RecordBook) {
  // Files can be shared by mistake. A previous declaration never authorizes a new handoff.
  const draft = book.draft.medium==='method' && chooseRoutes(book.draft).stop ? blankWork() : book.draft;
  const text = JSON.stringify({ version: 1, draft, editions:book.editions }, (key, value) =>
    key==='editor' || key==='cleared' || key==='affiliateApproved' ? undefined : key === 'rights' || key === 'invited' ? false : value, 2);
  if (text.length>4_000_000 || new TextEncoder().encode(text).length>4_000_000) throw Error('記録が大きすぎます。');
  return text;
}
function invalid(): never { throw Error('記録を読み込めません。Eveで保存した作品の記録を選んでください。'); }
function parseWork(input: Work): Work {
  if (!input || typeof input !== 'object' || typeof input.medium !== 'string' || !Object.hasOwn(media, input.medium)
    || typeof input.goal !== 'string' || !Object.hasOwn(goals, input.goal) ||
    !['pc','web','roblox','other'].includes(input.gameBuild) ||
    !Array.isArray(input.excluded) || input.excluded.length > Object.keys(channels).length ||
    !input.excluded.every(id => typeof id === 'string' && Object.hasOwn(channels, id))) invalid();
  const { title, by, brief, sample, medium, goal, gameBuild, adult, paused, ownSite, excluded } = input;
  if ([adult, paused, ownSite].some(v => typeof v !== 'boolean') ||
      [title, by, brief, sample].some((v, i) => typeof v !== 'string' || v.length > [80, 48, 600, 1200][i])) invalid();
  return { title, by, brief, sample, medium, goal, gameBuild, adult, paused, ownSite,
    exclusive:!!input.exclusive, filmExt:input.filmExt===undefined?undefined:input.filmExt==='mp4'?'mp4':'webm',
    excluded, origin: 'unknown', rights: false, invited: false };
}
function parseStats(stats: Stats) {
  const { views, requests, orders, refunds } = stats;
  const clean = { views, requests, orders, refunds };
  advice(clean);
  return clean;
}
export function readBook(text: string): RecordBook {
  try {
    if (text.length > 4_000_000) invalid();
    const {version, draft, editions} = JSON.parse(text);
    if (version !== 1 || !Array.isArray(editions) || editions.length > 100) invalid();
    const loaded = { draft: parseWork(draft), editions: editions.map((entry: Edition) => {
      if (typeof entry.id !== 'string' || !Object.hasOwn(channels, entry.id) ||
        !Array.isArray(entry.trail) || entry.trail.length > 4) invalid();
      const work = parseWork(entry.work);
      let restored: Edition = {id: entry.id, work: {...work, paused: false}, trail: []};
      for (const item of entry.trail) {
        if (typeof item.at !== 'string' || typeof item.ref !== 'string' || item.at.length > 40) invalid();
        restored = advanceEdition(restored, item.step, item.ref, item.at);
      }
      if (entry.stats && !restored.trail.some(item => item.step === '公開')) invalid();
      return { ...restored, work, cash:entry.cash===undefined ? undefined : readCash(entry.cash), stats: entry.stats ? parseStats(entry.stats) : undefined };
    }) };
    validateCashBook(loaded.editions.map(e=>e.cash));
    return loaded;
  } catch { return invalid(); }
}
export function rememberEdition(book: RecordBook, id: Channel, permitted: readonly Channel[]): RecordBook {
  const work = book.draft;
  const plan = chooseRoutes(work);
  if (![...plan.main,...plan.promo].some(r=>r.id===id)) throw Error('この作品には選べない掲載先です。');
  if (!work.rights || work.paused || !permitted.includes(id)) throw Error('作品の条件を確認してください。');
  if (book.editions.length >= 100) throw Error('記録は100件までです。保存後に新しい記録を始めてください。');
  if (book.editions.some(e => e.id === id && e.work.title.trim() === work.title.trim() &&
    e.work.by.trim() === work.by.trim() && e.work.medium === work.medium && e.trail.at(-1)?.step !== '取り下げ'))
    throw Error('この名義と作品は記録済みです。運用記録から続きを開いてください。');
  const editionId = crypto.randomUUID();
  const editor = assignEditor(work,id,editionId);
  return { draft: blankWork(), editions: [{ work: {...work, rights: false, invited: false}, editor, cash:emptyCash(editionId), id, trail: [] }, ...book.editions] };
}
