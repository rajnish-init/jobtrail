// Versioned storage format.
//   v1: a bare array of applications (jobtrail 0.1)
//   v2: { version: 2, apps: [...] } with every app sanitised
//   v3: ghost.postedDaysAgo replaced by ghost.postedOn, so the posting keeps ageing
// migrate() accepts anything that was ever stored and returns the current shape.
import { STATUSES } from './followup.js';
import { normalizeStatus } from './io.js';
import { addDays, todayISO, isISODate } from './dates.js';

export const SCHEMA_VERSION = 3;

// Each entry upgrades data from version N to N+1. Per-app cleanup happens in sanitize().
const MIGRATIONS = {
  1: (data) => ({ ...data, version: 2 }),
  // "Posted 12 days ago" was relative to when it was entered: the app's savedOn/appliedOn.
  2: (data, today) => ({
    ...data,
    version: 3,
    apps: data.apps.map((a) => {
      const g = a?.ghost;
      if (!g || g.postedOn || g.postedDaysAgo == null || g.postedDaysAgo === '') return a;
      const { postedDaysAgo, ...ghost } = g;
      const anchor = [a.savedOn, a.appliedOn].find(isISODate) || today;
      return { ...a, ghost: { ...ghost, postedOn: addDays(anchor, -Number(postedDaysAgo)) } };
    }),
  }),
};

const empty = () => ({ version: SCHEMA_VERSION, apps: [] });

export function migrate(raw, today = todayISO()) {
  let data;
  if (Array.isArray(raw)) data = { version: 1, apps: raw };
  else if (raw && typeof raw === 'object' && Array.isArray(raw.apps)) data = { ...raw, version: Number(raw.version) || 1 };
  else return empty();
  // Data from a newer jobtrail is kept as-is rather than thrown away.
  while (data.version < SCHEMA_VERSION) data = MIGRATIONS[data.version](data, today);
  return { ...data, apps: data.apps.map(sanitize).filter(Boolean) };
}

/** Make one stored application safe to render and reason about. */
export function sanitize(app, i = 0) {
  if (!app || typeof app !== 'object') return null;
  const out = { ...app };
  out.id = typeof out.id === 'string' && out.id ? out.id : `legacy-${i}-${Math.random().toString(36).slice(2, 8)}`;
  for (const k of ['company', 'role']) out[k] = out[k] == null ? '' : String(out[k]);
  if (!STATUSES.includes(out.status)) out.status = normalizeStatus(out.status) || (out.appliedOn ? 'applied' : 'saved');
  out.followUps = Array.isArray(out.followUps) ? out.followUps.filter((d) => typeof d === 'string') : [];
  if (out.ghost != null && typeof out.ghost !== 'object') delete out.ghost;
  return out;
}
