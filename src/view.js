// Filtering and sorting for the applications list. Pure functions, no DOM.
import { CLOSED, STATUSES } from './followup.js';

const fold = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Every word in the query must appear in company, role, source, contact or notes. */
export function matches(app, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([app.company, app.role, app.source, app.contactName, app.notes, app.location].join(' '));
  return words.every((w) => hay.includes(w));
}

export function inGroup(app, group) {
  if (group === 'all') return true;
  if (group === 'open') return !CLOSED.has(app.status);
  if (group === 'closed') return CLOSED.has(app.status);
  return app.status === group;
}

export function filterApps(apps, { group = 'open', query = '' } = {}) {
  return apps.filter((a) => inGroup(a, group) && matches(a, query));
}

/** Counts for the filter menu: open, all, closed and each status. */
export function groupCounts(apps) {
  const c = { open: 0, all: apps.length, closed: 0 };
  for (const a of apps) {
    c[a.status] = (c[a.status] || 0) + 1;
    if (inGroup(a, 'closed')) c.closed++;
    else c.open++;
  }
  return c;
}

/** Date the application entered its current status. */
export function stageSince(app) {
  const h = (app.history || []).filter((e) => (e.type === 'status' || e.type === 'created') && e.to === app.status);
  if (h.length) return h[h.length - 1].on;
  if (['screening', 'interviewing', 'offer', 'rejected'].includes(app.status) && app.respondedOn) return app.respondedOn;
  return app.appliedOn || app.savedOn || '';
}

export const BOARD_COLUMNS = ['saved', 'applied', 'screening', 'interviewing', 'offer'];

/** Group for the board: one column per open stage, plus everything closed. */
export function boardColumns(apps) {
  const cols = Object.fromEntries([...BOARD_COLUMNS, 'closed'].map((k) => [k, []]));
  for (const a of apps) (BOARD_COLUMNS.includes(a.status) ? cols[a.status] : cols.closed).push(a);
  return cols;
}

const dateOf = (a) => a.appliedOn || a.savedOn || '';

/**
 * key: 'role' | 'status' | 'applied' | 'ghost'; dir: 'asc' | 'desc'
 * scoreOf: (app) => number, used for 'ghost'
 * Ties fall back to newest first so the order is stable and predictable.
 */
export function sortApps(apps, { key = 'applied', dir = 'desc', scoreOf = () => 0 } = {}) {
  const cmp = {
    role: (a, b) => `${a.role} ${a.company}`.localeCompare(`${b.role} ${b.company}`, undefined, { sensitivity: 'base' }),
    status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
    applied: (a, b) => dateOf(a).localeCompare(dateOf(b)),
    ghost: (a, b) => scoreOf(a) - scoreOf(b),
  }[key] || (() => 0);
  const sign = dir === 'asc' ? 1 : -1;
  if (key === 'ghost') {
    // Score each application once rather than on every comparison (n log n -> n).
    const scored = apps.map((a) => [scoreOf(a), a]);
    scored.sort(([x, a], [y, b]) => sign * (x - y) || dateOf(b).localeCompare(dateOf(a)));
    return scored.map(([, a]) => a);
  }
  return [...apps].sort((a, b) => sign * cmp(a, b) || dateOf(b).localeCompare(dateOf(a)));
}
