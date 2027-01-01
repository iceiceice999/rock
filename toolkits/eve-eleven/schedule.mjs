/*
 * Eve 08 / 10 / 11
 *
 * This module is deliberately dependency-free.  It can run in a browser
 * module, in a worker, or in the Node test runner.  `state` is the caller's
 * persistent object and is mutated in place.  There is no network adapter in
 * this file.  Item 08 accepts only a simulated adapter result.
 */

const VALID_STATUS = new Set(['done', 'blocked', 'partial', 'failed', 'pending']);
const JST_HOUR = 9;

export const help = {
  '08': 'X予約の下書き・予約・取消・モック結果確認。実Xには送信しません。action は create, cancel, tick, list です。',
  '10': '本人同意付きの合成センサーイベント。無信号は通信不明として扱い、人物の不在や危険を推定しません。action は consent, revoke, stop, resume, event, list です。',
  '11': '本人向け毎週金曜09:00 JSTリマインド。2週間停止・再開・変更・取消・削除と重複防止。action は create, edit, pause, resume, cancel, delete, tick, list です.',
};

export const examples = {
  '08': {
    action: 'create', id: 'x-demo-1', target: 'official-mock',
    publishAt: '2027-01-02T01:00:00.000Z', body: '新しい記事を公開しました。',
    adapterResult: 'success',
  },
  '10': {
    action: 'event', eventId: 'mii-demo-1', kind: 'no_signal',
    recipientId: 'owner', consent: true,
  },
  '11': {
    action: 'create', id: 'weekly-reminder-1',
    text: '今週の資料を整理する', timezone: 'Asia/Tokyo',
  },
};

function baseState(state) {
  if (!state || typeof state !== 'object') throw new TypeError('state must be an object');
  if (!Array.isArray(state.notifications)) state.notifications = [];
  if (!Array.isArray(state.history)) state.history = [];
  if (!state.eight || typeof state.eight !== 'object') state.eight = { items: [] };
  if (!Array.isArray(state.eight.items)) state.eight.items = [];
  if (!state.ten || typeof state.ten !== 'object') state.ten = { recipients: {}, stopped: false, events: [], streaks: {} };
  if (!state.ten.recipients || typeof state.ten.recipients !== 'object') state.ten.recipients = {};
  if (!Array.isArray(state.ten.events)) state.ten.events = [];
  if (!state.ten.streaks || typeof state.ten.streaks !== 'object') state.ten.streaks = {};
  if (!state.eleven || typeof state.eleven !== 'object') state.eleven = { items: [] };
  if (!Array.isArray(state.eleven.items)) state.eleven.items = [];
  return state;
}

function result(status, data = {}, notifications = []) {
  if (!VALID_STATUS.has(status)) throw new Error(`invalid status: ${status}`);
  return { status, notifications: Array.isArray(notifications) ? notifications : [], ...data };
}

function nowDate(ctx) {
  const value = ctx && ctx.now ? ctx.now : new Date().toISOString();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError('ctx.now must be an ISO date');
  return date;
}

function idFor(input, prefix, ctx) {
  return String(input.id || `${prefix}-${ctx && ctx.runId ? ctx.runId : Date.now()}`);
}

function appendHistory(state, entry) {
  state.history.push({ ...entry, at: entry.at || new Date().toISOString() });
  return state.history[state.history.length - 1];
}

function localNotification(state, notification) {
  const id = String(notification.id);
  if (state.notifications.some((item) => item.id === id)) return false;
  state.notifications.push({ ...notification, id, delivery: 'local' });
  return true;
}

function runEight(input, state, ctx) {
  const action = input.action || 'list';
  const now = nowDate(ctx);
  const items = state.eight.items;
  if (action === 'list') {
    return result('done', { pending: items.filter((item) => ['scheduled', 'retry_wait', 'unknown', 'reauth_required'].includes(item.state)), items: [...items] });
  }
  if(action==='draft'){
    const title=String(input.title||'').trim();
    if(!title||!/^https:\/\/[^\s]+$/.test(input.url))return result('blocked',{reason:'title_https_url_required'});
    const drafts=[title+'を公開しました。\n'+input.url,'今回の読み物は「'+title+'」です。詳細はこちら。\n'+input.url];
    return result('done',{drafts,simulatedOnly:true,sent:false});
  }
  if (action === 'create') {
    if (!input.body || !input.publishAt || !input.target) return result('blocked', { reason: 'body_publishAt_target_required' });
    const publish = new Date(input.publishAt);
    if(!/(?:Z|[+-]\d\d:\d\d)$/.test(input.publishAt))return result('blocked',{reason:'timezone_required'});
    if (Number.isNaN(publish.getTime())) return result('blocked', { reason: 'invalid_publishAt' });
    const id = idFor(input, 'x', ctx);
    const key = `${input.target}|${publish.toISOString()}|${String(input.body)}`;
    if (items.some((item) => item.key === key && !['canceled', 'expired'].includes(item.state))) {
      return result('blocked', { reason: 'duplicate_schedule', key });
    }
    if(items.some(x=>x.id===id))return result('blocked',{reason:'duplicate_id'});
    const version = Number(input.version || 1);
    items.push({ id, logicalId: id, key, target: String(input.target), body: String(input.body), publishAt: publish.toISOString(), state: 'scheduled', version, mockId: `mock:${id}:v${version}`, createdAt: now.toISOString() });
    appendHistory(state, { kind: '08.create', id, key, at: now.toISOString() });
    return result('done', { id, state: 'scheduled', delivery: 'simulated_only' });
  }
  if (action === 'cancel') {
    const item = items.find((candidate) => candidate.id === input.id);
    if (!item) return result('blocked', { reason: 'unknown_id' });
    if (['sent', 'expired', 'superseded', 'canceled'].includes(item.state)) return result('blocked', { reason: 'already_final', id: item.id, state: item.state });
    if (new Date(item.publishAt).getTime() <= now.getTime()) return result('blocked', { reason: 'not_future', id: item.id, publishAt: item.publishAt });
    item.state = 'canceled';
    item.canceledAt = now.toISOString();
    appendHistory(state, { kind: '08.cancel', id: item.id, at: now.toISOString() });
    return result('done', { id: item.id, state: item.state });
  }
  if (action === 'edit') {
    const item = items.find((candidate) => candidate.id === input.id);
    if (!item) return result('blocked', { reason: 'unknown_id' });
    if (item.state !== 'scheduled') return result('blocked', { reason: 'immutable_after_dispatch', id: item.id, state: item.state });
    const publish = new Date(input.publishAt || item.publishAt);
    if (Number.isNaN(publish.getTime()) || publish.getTime() <= now.getTime()) return result('blocked', { reason: 'future_publishAt_required' });
    const target = String(input.target || item.target);
    const body = String(input.body || item.body);
    const version = item.version + 1;
    const newId = `${item.logicalId || item.id}:v${version}`;
    const key = `${target}|${publish.toISOString()}|${body}`;
    if (items.some((candidate) => candidate.key === key && !['canceled', 'expired', 'superseded'].includes(candidate.state))) return result('blocked', { reason: 'duplicate_schedule', key });
    item.state = 'superseded';
    item.supersededAt = now.toISOString();
    const replacement = { id: newId, logicalId: item.logicalId || item.id, key, target, body, publishAt: publish.toISOString(), state: 'scheduled', version, mockId: `mock:${newId}:v${version}`, createdAt: now.toISOString() };
    items.push(replacement);
    appendHistory(state, { kind: '08.edit', previousId: item.id, id: newId, version, at: now.toISOString() });
    return result('done', { previousId: item.id, id: newId, item: { ...replacement } });
  }
  if (action === 'reconcile') {
    const item = items.find((candidate) => candidate.id === input.id);
    if (!item) return result('blocked', { reason: 'unknown_id' });
    if (item.state !== 'unknown') return result('blocked', { reason: 'reconcile_requires_unknown', id: item.id, state: item.state });
    if (String(input.mockId || '') !== item.mockId) return result('blocked', { reason: 'mock_id_required', expected: item.mockId });
    if (!['success', 'expired'].includes(input.adapterResult)) return result('blocked', { reason: 'reconcile_result_required' });
    item.state = input.adapterResult === 'success' ? 'sent' : 'expired';
    item.reconciledAt = now.toISOString();
    appendHistory(state, { kind: '08.reconcile', id: item.id, mockId: item.mockId, adapter: input.adapterResult, at: now.toISOString() });
    return result(item.state === 'sent' ? 'done' : 'failed', { id: item.id, state: item.state, reconciled: true, simulatedOnly: true });
  }
  if (action === 'reauth') {
    const item = items.find((candidate) => candidate.id === input.id);
    if (!item) return result('blocked', { reason: 'unknown_id' });
    if (item.state !== 'reauth_required') return result('blocked', { reason: 'reauth_requires_expired_auth', state: item.state });
    if (input.target && String(input.target) !== item.target) return result('blocked', { reason: 'wrong_target', expected: item.target });
    if (!input.authId) return result('blocked', { reason: 'auth_id_required' });
    item.authVersion = Number(item.authVersion || 0) + 1;
    item.state = 'scheduled';
    item.retryAt = now.toISOString();
    item.reauthAt = now.toISOString();
    appendHistory(state, { kind: '08.reauth', id: item.id, authVersion: item.authVersion, at: now.toISOString() });
    return result('done', { id: item.id, state: item.state, authVersion: item.authVersion });
  }
  if (action === 'tick') {
    const adapter = input.adapterResult;
    const touched = [];
    for (const item of items) {
      if(input.id && input.id!==item.id)continue;
      if (item.state !== 'scheduled' && item.state !== 'retry_wait' && item.state !== 'unknown' && item.state !== 'reauth_required') continue;
      if (new Date(item.publishAt).getTime() > now.getTime()) continue;
      if (input.target && String(input.target) !== item.target) {
        touched.push({ id: item.id, state: item.state, reason: 'wrong_target' });
        continue;
      }
      if (item.state === 'unknown') {
        touched.push({ id: item.id, state: item.state, reason: 'reconcile_required', mockId: item.mockId });
        continue;
      }
      if (item.state === 'reauth_required') {
        touched.push({ id: item.id, state: item.state, reason: 'reauth_required' });
        continue;
      }
      if (item.state === 'retry_wait' && item.retryAt && new Date(item.retryAt).getTime() > now.getTime()) {
        touched.push({ id: item.id, state: item.state, reason: 'retry_wait', retryAt: item.retryAt });
        continue;
      }
      if (!['success', '429', 'expired', 'unknown'].includes(adapter)) {
        touched.push({ id: item.id, state: item.state, reason: 'adapter_result_required' });
        continue;
      }
      if (adapter === 'success') {item.state = 'sent';item.mockPostId=item.mockId;item.checkedAt=now.toISOString();}
      else if (adapter === '429') {
        const retryDate = input.retryAfter ? new Date(input.retryAfter) : new Date(now.getTime() + 60000);
        if (Number.isNaN(retryDate.getTime()) || retryDate<=now) {
          touched.push({ id: item.id, state: item.state, reason: 'invalid_retry_after' });
          continue;
        }
        item.state = 'retry_wait';
        item.lastFailure = '429';
        item.retryAt = retryDate.toISOString();
      }
      else if (adapter === 'expired') { item.state = 'reauth_required'; item.lastFailure = 'expired'; item.reauthRequired = true; }
      else { item.state = 'unknown'; item.lastFailure = 'response_unknown'; }
      touched.push({ id: item.id, state: item.state });
      appendHistory(state, { kind: '08.tick', id: item.id, adapter, at: now.toISOString() });
    }
    const pending = items.some((item) => ['scheduled', 'retry_wait', 'unknown', 'reauth_required'].includes(item.state));
    const status = touched.some((item) => item.reason === 'wrong_target') ? 'blocked' : touched.some((item) => item.state === 'reauth_required') ? 'partial' : touched.some((item) => item.state === 'unknown') ? 'partial' : touched.some((item) => item.state === 'retry_wait') || pending ? 'pending' : 'done';
    return result(status, { touched, simulatedOnly: true, pending: items.filter((item) => ['scheduled', 'retry_wait', 'unknown', 'reauth_required'].includes(item.state)) });
  }
  return result('blocked', { reason: 'unknown_action', action });
}

function runTen(input, state, ctx) {
  const action = input.action || 'list';
  const now = nowDate(ctx);
  const recipients = state.ten.recipients;
  if (action === 'list') return result('done', { recipients: { ...recipients }, events: [...state.ten.events], stopped: !!state.ten.stopped });
  if(input.recipientId&&Object.hasOwn(Object.prototype,input.recipientId))return result('blocked',{reason:'invalid_recipient'});
  if (action === 'consent') {
    if (!input.recipientId) return result('blocked', { reason: 'recipient_required' });
    recipients[String(input.recipientId)] = { consent: true, label: String(input.label || input.recipientId), updatedAt: now.toISOString() };
    return result('done', { recipientId: String(input.recipientId), consent: true });
  }
  if (action === 'revoke') {
    if (!input.recipientId || !recipients[input.recipientId]) return result('blocked', { reason: 'unknown_recipient' });
    recipients[input.recipientId] = { ...recipients[input.recipientId], consent: false, updatedAt: now.toISOString() };
    return result('done', { recipientId: String(input.recipientId), consent: false });
  }
  if (action === 'stop' || action === 'resume') {
    state.ten.stopped = action === 'stop';
    return result('done', { stopped: state.ten.stopped });
  }
  if (action !== 'event') return result('blocked', { reason: 'unknown_action', action });
  if (state.ten.stopped) return result('blocked', { reason: 'monitor_stopped' });
  if (!input.eventId || !input.kind) return result('blocked', { reason: 'eventId_kind_required' });
  const eventId = String(input.eventId);
  if (state.ten.events.some((event) => event.eventId === eventId)) return result('done', { duplicate: true, eventId, notifications: [] });
  const requested = Array.isArray(input.recipientIds) ? input.recipientIds.map(String) : [String(input.recipientId || '')].filter(Boolean);
  const eligible = [...new Set(requested)].filter((id) => recipients[id] && recipients[id].consent === true);
  if (!eligible.length) return result('blocked', { reason: 'consent_required', eventId, notifications: [] });
  const sensorId = String(input.sensorId || 'default');
  if(!['motion','no_signal','low_battery','no_detect','signal_ok','heartbeat'].includes(input.kind)||Object.hasOwn(Object.prototype,sensorId))return result('blocked',{reason:'invalid_sensor_event'});
  const previousStreak = state.ten.streaks[sensorId];
  const previousCount = typeof previousStreak === 'number' ? previousStreak : Number(previousStreak && previousStreak.count) || 0;
  const previousWarned = !!(previousStreak && typeof previousStreak === 'object' && previousStreak.warned);
  const isNoSignal = String(input.kind) === 'no_signal';
  const isGoodSignal = ['motion', 'no_detect', 'signal_ok', 'heartbeat'].includes(String(input.kind));
  let streak = previousCount;
  let warned = previousWarned;
  if (isNoSignal) {
    streak += 1;
  } else if (isGoodSignal) {
    streak = 0;
    warned = false;
  }
  const labels = { motion: '動きあり', low_battery: '電池低下', no_signal: 'センサー通信なし（人の不在や危険は判定していません）', no_detect: '検知なし' };
  const body = labels[input.kind] || `センサーイベント: ${String(input.kind)}`;
  state.ten.streaks[sensorId] = { count: streak, warned };
  state.ten.events.push({ eventId, kind: String(input.kind), sensorId, recipientIds: eligible, at: now.toISOString(), state: 'recorded' });
  if (isNoSignal && streak < 3) {
    appendHistory(state, { kind: '10.event', eventId, eventKind: input.kind, sensorId, streak, warning: false, at: now.toISOString() });
    return result('done', { eventId, kind: String(input.kind), sensorId, streak, warning: false, recorded: true }, []);
  }
  if (isNoSignal && warned) {
    appendHistory(state, { kind: '10.event', eventId, eventKind: input.kind, sensorId, streak, warning: false, at: now.toISOString() });
    return result('done', { eventId, kind: String(input.kind), sensorId, streak, warning: false, recorded: true }, []);
  }
  if (isNoSignal && streak >= 3) {
    warned = true;
    state.ten.streaks[sensorId] = { count: streak, warned: true };
  }
  const notifications = (isNoSignal && streak < 3) ? [] : eligible.map((recipientId) => ({ id: `mii:${eventId}:${recipientId}`, title: 'mii見守り', body, recipientId }));
  const delivered = notifications.filter((item) => localNotification(state, item));
  appendHistory(state, { kind: '10.event', eventId, eventKind: input.kind, sensorId, recipientIds: eligible, streak, warning: isNoSignal && streak >= 3, at: now.toISOString() });
  return result('done', { eventId, kind: String(input.kind), sensorId, streak, warning: isNoSignal && streak >= 3, recorded: true }, delivered);
}

function jstParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));
}

function nextFridayNine(date, hour = JST_HOUR) {
  const p = jstParts(date);
  const currentUtc = date.getTime();
  const todayUtc = Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0);
  const day = new Date(todayUtc).getUTCDay();
  let delta = (5 - day + 7) % 7;
  if (delta === 0 && (p.hour > hour || (p.hour === hour && (p.minute > 0 || p.second > 0 || date.getMilliseconds()>0)))) delta = 7;
  return new Date(todayUtc + delta * 86400000 + (hour - 9) * 3600000).toISOString();
}

function runEleven(input, state, ctx) {
  const action = input.action || 'list';
  const now = nowDate(ctx);
  const items = state.eleven.items;
  if (action === 'list') return result('done', { pending: items.filter((item) => item.state === 'active'), items: [...items] });
  if (action === 'create') {
    if (input.timezone&&input.timezone!=='Asia/Tokyo')return result('blocked',{reason:'timezone_not_supported'});
    if (!input.text) return result('blocked', { reason: 'text_required' });
    const id = idFor(input, 'reminder', ctx);
    if (items.some((item) => item.id === id)) return result('blocked', { reason: 'duplicate_id', id });
    const hour = Number(input.hour ?? JST_HOUR);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return result('blocked', { reason: 'invalid_hour' });
    const item = { id, text: String(input.text), timezone: 'Asia/Tokyo', weekday: 5, hour, recurring: true, state: 'active', nextAt: nextFridayNine(now, hour), version: 1, createdAt: now.toISOString() };
    items.push(item);
    appendHistory(state, { kind: '11.create', id, at: now.toISOString() });
    return result('done', { item: { ...item } });
  }
  if (action === 'tick') {
    const touched = [];
    for (const item of items.filter((candidate) => candidate.state === 'active' || candidate.state === 'paused')) {
      if (input.offline === true) continue;
      if (item.state === 'paused' && item.resumeAt && new Date(item.resumeAt).getTime() <= now.getTime()) {
        item.state = 'active';
        item.nextAt = nextFridayNine(now, item.hour);
        delete item.resumeAt;
      }
      while (item.state === 'active' && new Date(item.nextAt).getTime() <= now.getTime()) {
        const occurrence = `${item.id}:${item.nextAt}:v${item.version}`;
        const notification = { id: occurrence, title: 'Eveリマインド', body: item.text };
        if (localNotification(state, notification)) touched.push(notification);
        item.lastDeliveredAt = item.nextAt;
        item.nextAt = new Date(new Date(item.nextAt).getTime() + 7 * 86400000).toISOString();
      }
    }
    if(touched.length) appendHistory(state, { kind: '11.tick', ids: items.map((item) => item.id), delivered: touched.length, at: now.toISOString() });
    if (input.offline === true) return result('pending', { reason: 'device_offline', pending: items.filter((item) => item.state === 'active').map((item) => item.id) });
    return result(touched.length ? 'done' : 'pending', { delivered: touched.length, pending: items.filter((item) => item.state === 'active').map((item) => item.id) }, touched);
  }
  const item = items.find((candidate) => candidate.id === input.id);
  if (!item) return result('blocked', { reason: 'unknown_id' });
  if (action === 'edit') {
    if (item.state === 'deleted' || item.state === 'canceled') return result('blocked', { reason: 'already_final', id: item.id });
    if (input.text) item.text = String(input.text);
    if (input.hour !== undefined) {
      const hour = Number(input.hour);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return result('blocked', { reason: 'invalid_hour' });
      item.hour = hour;
    }
    item.version += 1;
    item.nextAt = nextFridayNine(now, item.hour);
    appendHistory(state, { kind: '11.edit', id: item.id, version: item.version, at: now.toISOString() });
    return result('done', { item: { ...item } });
  }
  if (action === 'pause') {
    if (item.state === 'active') {
      item.state = 'paused';
      const weeks = Number(input.weeks || 0);
      if(!Number.isInteger(weeks)||weeks<0||weeks>5200)return result('blocked',{reason:'invalid_weeks'});
      if (Number.isInteger(weeks) && weeks > 0) item.resumeAt = new Date(now.getTime() + weeks * 7 * 86400000).toISOString();
    }
    return result('done', { id: item.id, state: item.state, resumeAt: item.resumeAt || null });
  }
  if (action === 'resume') { if (item.state === 'paused'){item.state='active';delete item.resumeAt;item.nextAt=nextFridayNine(now,item.hour);} return result('done', { id: item.id, state: item.state }); }
  if (action === 'cancel') { if (item.state === 'active' || item.state === 'paused') item.state = 'canceled'; return result('done', { id: item.id, state: item.state }); }
  if (action === 'delete') { item.state = 'deleted'; item.deletedAt = now.toISOString(); return result('done', { id: item.id, state: item.state }); }
  return result('blocked', { reason: 'unknown_action', action });
}

export async function run(id, input = {}, state = {}, ctx = {}) {
  const normalized = String(id).padStart(2, '0');
  baseState(state);
  if (normalized === '08') return runEight(input, state, ctx);
  if (normalized === '10') return runTen(input, state, ctx);
  if (normalized === '11') return runEleven(input, state, ctx);
  return result('blocked', { reason: 'unknown_agent', id }, []);
}
