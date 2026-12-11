/**
 * Noah の負の出来事を、この端末だけに置く保存先（task 176 §2）。
 *
 * IndexedDB が使えないブラウザ、壊れた値、容量の失敗は、空の状態へ
 * 戻す。入力の原文をサーバーへ送る関数はここに置かない。
 */

import {
  NOAH_NEED_EVENT_SOURCES,
  noahNeedEventSensitive,
  noahNeedEvents,
  type NoahNeedEvent,
  type NoahNeedEventSource,
} from './noah-need-sources.ts';

export const NOAH_NEED_STORE_DB = 'noah-need';
export const NOAH_NEED_STORE_SCHEMA = 'noah-need-store/2' as const;
const STATE_STORE = 'state';
const STATE_KEY = 'current';

/** UI のイベントから時刻を直接読まず、確定した clock を純粋な計算へ渡す。 */
export function noahNeedClock(): number { return Date.now(); }
export function noahNeedTimezoneOffset(now: number): number { return -new Date(now).getTimezoneOffset(); }

export type NoahNeedDeclined = { key: string; at: number };
export type NoahNeedGapDeclined = { signature: string[]; at: number };

export type NoahNeedStoreState = {
  schema: typeof NOAH_NEED_STORE_SCHEMA;
  consent: Record<NoahNeedEventSource, boolean>;
  keepSensitive: boolean;
  homeRegions: string[];
  events: NoahNeedEvent[];
  declined: NoahNeedDeclined[];
  hidden: string[];
  gapDeclined: NoahNeedGapDeclined[];
};

export type NoahNeedRawEvent = Omit<NoahNeedEvent, 'source'> & { source: string };

const emptyConsent = (): Record<NoahNeedEventSource, boolean> =>
  Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, false])) as Record<NoahNeedEventSource, boolean>;

export function noahNeedInitialStore(): NoahNeedStoreState {
  return {
    schema: NOAH_NEED_STORE_SCHEMA,
    consent: emptyConsent(),
    keepSensitive: false,
    homeRegions: ['jp'],
    events: [],
    declined: [],
    hidden: [],
    gapDeclined: [],
  };
}

const isSource = (value: unknown): value is NoahNeedEventSource =>
  typeof value === 'string' && (NOAH_NEED_EVENT_SOURCES as readonly string[]).includes(value);

function validEvent(value: unknown): value is NoahNeedEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  return isSource(event.source) && typeof event.text === 'string' && event.text.length <= 300 && Number.isFinite(event.at);
}

/** IDB の値を、未知の項目や壊れた配列を取り除いた形へする。 */
export function noahNeedStoreParse(value: unknown, now = Date.now()): NoahNeedStoreState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return noahNeedInitialStore();
  const input = value as Record<string, unknown>;
  if (input.schema !== NOAH_NEED_STORE_SCHEMA) return noahNeedInitialStore();
  const initial = noahNeedInitialStore();
  const rawConsent = input.consent;
  if (rawConsent && typeof rawConsent === 'object' && !Array.isArray(rawConsent)) {
    for (const source of NOAH_NEED_EVENT_SOURCES) {
      if (typeof (rawConsent as Record<string, unknown>)[source] === 'boolean')
        initial.consent[source] = (rawConsent as Record<string, boolean>)[source];
    }
  }
  initial.keepSensitive = input.keepSensitive === true;
  if (Array.isArray(input.homeRegions)) {
    const regions = input.homeRegions.filter((region): region is string => typeof region === 'string' && /^[a-z-]{2,16}$/u.test(region));
    if (regions.length) initial.homeRegions = [...new Set(regions)].slice(0, 8);
  }
  const rawEvents = Array.isArray(input.events) ? input.events.filter(validEvent) : [];
  try {
    initial.events = noahNeedEvents(rawEvents.map((event) => ({ ...event, source: event.source })), initial.consent, now)
      .filter((event) => initial.keepSensitive || !noahNeedEventSensitive(event));
  } catch {
    initial.events = [];
  }
  if (Array.isArray(input.declined)) {
    initial.declined = input.declined.filter((row): row is NoahNeedDeclined =>
      !!row && typeof row === 'object' && typeof (row as Record<string, unknown>).key === 'string' && Number.isFinite((row as Record<string, unknown>).at),
    ).slice(0, 500);
  }
  if (Array.isArray(input.hidden)) initial.hidden = [...new Set(input.hidden.filter((key): key is string => typeof key === 'string' && key.length <= 240))].slice(0, 500);
  if (Array.isArray(input.gapDeclined)) {
    initial.gapDeclined = input.gapDeclined.filter((row): row is NoahNeedGapDeclined =>
      !!row && typeof row === 'object' && Array.isArray((row as Record<string, unknown>).signature)
      && ((row as Record<string, unknown>).signature as unknown[]).every((term: unknown) => typeof term === 'string' && term.length <= 24)
      && Number.isFinite((row as Record<string, unknown>).at),
    ).map((row) => ({ signature: [...new Set(row.signature)].slice(0, 8), at: row.at })).slice(0, 500);
  }
  return initial;
}

export type NoahNeedRememberResult = { state: NoahNeedStoreState; accepted: NoahNeedEvent[]; stored: NoahNeedEvent[]; saved?: boolean };

/** 純粋な保存前処理。UI の試験と、本番の IDB 書き込みの両方で使う。 */
export function noahNeedApplyEvents(state: NoahNeedStoreState, raw: readonly NoahNeedRawEvent[], now: number): NoahNeedRememberResult {
  let accepted: NoahNeedEvent[] = [];
  try { accepted = noahNeedEvents(raw, state.consent, now); }
  catch { return { state, accepted: [], stored: [] }; }
  const stored = accepted.filter((event) => state.keepSensitive || !noahNeedEventSensitive(event));
  const all = [...state.events, ...stored];
  let events: NoahNeedEvent[] = [];
  try { events = noahNeedEvents(all.map((event) => ({ ...event, source: event.source })), state.consent, now); }
  catch { events = state.events; }
  if (!state.keepSensitive) events = events.filter((event) => !noahNeedEventSensitive(event));
  return { state: { ...state, events }, accepted, stored };
}

export function noahNeedSetConsent(state: NoahNeedStoreState, source: NoahNeedEventSource, enabled: boolean, now = Date.now()): NoahNeedStoreState {
  const next = { ...state, consent: { ...state.consent, [source]: enabled } };
  if (!enabled) next.events = next.events.filter((event) => event.source !== source);
  return noahNeedStoreParse(next, now);
}

export function noahNeedSetSensitiveRetention(state: NoahNeedStoreState, keepSensitive: boolean, now = Date.now()): NoahNeedStoreState {
  const next = { ...state, keepSensitive };
  if (!keepSensitive) next.events = next.events.filter((event) => !noahNeedEventSensitive(event));
  return noahNeedStoreParse(next, now);
}

export function noahNeedClear(state: NoahNeedStoreState): NoahNeedStoreState {
  return { ...state, events: [], declined: [], gapDeclined: [] };
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(NOAH_NEED_STORE_DB, 1);
      request.onupgradeneeded = () => { request.result.createObjectStore(STATE_STORE); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDBを開けません。'));
    } catch (error) { reject(error); }
  });
}

export async function noahNeedStoreLoad(now = Date.now()): Promise<NoahNeedStoreState> {
  try {
    const db = await openDatabase();
    if (!db) return noahNeedInitialStore();
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STATE_STORE, 'readonly').objectStore(STATE_STORE).get(STATE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return noahNeedStoreParse(value, now);
  } catch { return noahNeedInitialStore(); }
}

export type NoahNeedStoreUpdateResult = { state: NoahNeedStoreState; saved: boolean };
export type NoahNeedStoreOperation = (current: NoahNeedStoreState) => NoahNeedStoreState;

/**
 * 現在の値を readwrite transaction の中で読み、操作した値だけを保存する。
 *
 * 画面が最初に読んだスナップショットを丸ごと put すると、別タブの同意撤回や
 * 全消去を古い画面が復活させる。操作は必ずこの関数へ渡し、transaction 内の
 * current に対してだけ適用する。
 */
export async function noahNeedStoreUpdate(operation: NoahNeedStoreOperation, now = Date.now()): Promise<NoahNeedStoreUpdateResult> {
  let fallback = noahNeedInitialStore();
  const applyFallback = () => {
    try { return noahNeedStoreParse(operation(fallback), now); }
    catch { return fallback; }
  };
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    if (!db) return { state: applyFallback(), saved: false };
    const database = db;
    let next = fallback;
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STATE_STORE, 'readwrite');
      const objectStore = transaction.objectStore(STATE_STORE);
      const request = objectStore.get(STATE_KEY);
      request.onsuccess = () => {
        try {
          fallback = noahNeedStoreParse(request.result, now);
          next = noahNeedStoreParse(operation(fallback), now);
          objectStore.put(next, STATE_KEY);
        } catch (error) {
          try { transaction.abort(); } catch { /* 既に終了した transaction */ }
          reject(error);
        }
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDBの読み込みに失敗しました。'));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDBへの保存に失敗しました。'));
    });
    return { state: next, saved: true };
  } catch { return { state: applyFallback(), saved: false }; }
  finally { db?.close(); }
}

export async function noahNeedRemember(raw: NoahNeedRawEvent, now = Date.now()): Promise<NoahNeedRememberResult> {
  let result: NoahNeedRememberResult = { state: noahNeedInitialStore(), accepted: [], stored: [] };
  const update = await noahNeedStoreUpdate((current) => {
    result = noahNeedApplyEvents(current, [raw], now);
    return result.state;
  }, now);
  return { ...result, state: update.state, saved: update.saved };
}

export async function noahNeedRememberMany(raw: readonly NoahNeedRawEvent[], now = Date.now()): Promise<NoahNeedRememberResult> {
  let result: NoahNeedRememberResult = { state: noahNeedInitialStore(), accepted: [], stored: [] };
  const update = await noahNeedStoreUpdate((current) => {
    result = noahNeedApplyEvents(current, raw, now);
    return result.state;
  }, now);
  return { ...result, state: update.state, saved: update.saved };
}
