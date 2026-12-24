// Only counts, fixed test categories and content identifiers cross the inspection boundary.
function check(ok) {
  if (!ok) throw new Error('inconsistent Zword evidence');
}

const fields = [
  'matched',
  'identical',
  'changed',
  'added',
  'removed',
  'unmatched_old',
  'unmatched_new',
  'ambiguous_groups',
];
const validId = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const count = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000;

function page(diff, view, offset) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = diff(view, offset);
    if (result.status !== 'preparing') return result;
  }
  return { status: 'preparing' };
}

export function inspectRockd(diff, oldId, newId) {
  check(validId(oldId) && validId(newId));
  const summary = page(diff, 'summary', 0);
  if (['preparing', 'failed', 'unsupported', 'error'].includes(summary.status))
    return { status: summary.status, outcome: 'needs_review', coverageLimited: true };
  const counts = Object.fromEntries(fields.map((key) => [key, summary.counts[key]]));
  check(fields.every((key) => count(counts[key])));
  check(counts.matched === counts.changed + counts.identical);
  check(
    counts.ambiguous_groups <= counts.unmatched_old && counts.ambiguous_groups <= counts.unmatched_new,
  );
  const verify = (result, view) => {
    check(['complete', 'partial'].includes(result.status) && result.status === summary.status);
    check(result.view === view && validId(result.diff_id) && result.diff_id === summary.diff_id);
    check(result.old.binary_id === oldId && result.new.binary_id === newId);
    check(fields.every((key) => result.counts[key] === counts[key]));
    check(
      result.status === 'partial'
        ? Array.isArray(result.partial) && result.partial.length > 0
        : result.partial === undefined,
    );
  };
  verify(summary, 'summary');
  // summary.most_changed contains only the first ten pairs. Check all pages,
  // including the final offset, and never expose arbitrary symbol names.
  const seen = { old: new Set(), new: new Set() };
  const observations = new Set();
  function record(fn, side) {
    check(typeof fn?.address === 'string' && /^0x[0-9a-f]+$/i.test(fn.address));
    const id = BigInt(fn.address);
    check(!seen[side].has(id));
    seen[side].add(id);
  }
  for (const view of ['changed', 'added', 'removed', 'unmatched']) {
    const total = counts[view === 'unmatched' ? 'ambiguous_groups' : view];
    let offset = 0;
    while (offset < total) {
      const result = page(diff, view, offset);
      verify(result, view);
      const rows = result.rows;
      check(result.offset === offset && result.total === total && Array.isArray(rows));
      check(rows.length > 0 && rows.length <= 64 && rows.length <= total - offset);
      for (const row of rows) {
        if (view === 'changed') {
          check(row.class === 'changed');
          record(row.old, 'old');
          record(row.new, 'new');
          if (row.old.name === row.new.name && ['save_counter', 'load_state'].includes(row.old.name))
            observations.add('persistence');
        } else if (view === 'unmatched') {
          for (const side of ['old', 'new']) {
            check(Array.isArray(row[side]) && row[side].length > 0);
            for (const fn of row[side]) record(fn, side);
          }
        } else record(row, view === 'added' ? 'new' : 'old');
      }
      offset += rows.length;
      check(result.next_offset === (offset === total ? null : offset));
    }
  }
  const coverageLimited =
    summary.status !== 'complete' ||
    counts.matched === 0 ||
    counts.unmatched_old > 0 ||
    counts.unmatched_new > 0;
  const changes = counts.changed + counts.added + counts.removed;
  const reasons = new Set();
  for (const reason of summary.partial ?? []) {
    check(typeof reason === 'string');
    const key = reason.split(':', 1)[0];
    reasons.add(
      ['old_function_index_partial', 'new_function_index_partial', 'work_bound_reached'].includes(key)
        ? key
        : 'other_partial',
    );
  }
  if (counts.unmatched_old || counts.unmatched_new) reasons.add('unmatched');
  if (!counts.matched) reasons.add('no_matches');
  return {
    status: summary.status,
    subjects: [[summary.old.binary_id], [summary.new.binary_id]],
    diffId: summary.diff_id,
    counts,
    coverageLimited,
    reasons: [...reasons],
    sameBytes: oldId === newId,
    testGroups: [...observations],
    outcome: coverageLimited || changes || oldId !== newId ? 'needs_review' : 'passed',
  };
}

// A DEX sweep covers selected methods, never package equivalence or permissions.
export function inspectDex(id, classes, result) {
  const keys = ['complete', 'partial', 'unsupported', 'failed', 'pending'];
  check(validId(id) && result.binary_id === id && validId(result.sweep_id));
  check(count(classes) && count(result.method_count) && keys.every((key) => count(result[key])));
  check(keys.reduce((sum, key) => sum + result[key], 0) === result.method_count);
  return {
    id,
    classes,
    methods: result.method_count,
    sweepId: result.sweep_id,
    ...Object.fromEntries(keys.map((key) => [key, result[key]])),
  };
}

export function inspectAndroid(before, after) {
  const total = (parts) =>
    Object.fromEntries(
      ['classes', 'methods', 'complete', 'partial', 'unsupported', 'failed', 'pending'].map((key) => [
        key,
        parts.reduce((sum, item) => sum + item[key], 0),
      ]),
    );
  return {
    status: 'dex_only',
    outcome: 'needs_review',
    coverageLimited: true,
    subjects: [before, after].map((parts) => parts.map((part) => part.id)),
    old: total(before),
    new: total(after),
    sweeps: [before, after],
  };
}
