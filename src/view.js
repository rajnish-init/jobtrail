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
  return [...apps].sort((a, b) => sign * cmp(a, b) || dateOf(b).localeCompare(dateOf(a)));
}
