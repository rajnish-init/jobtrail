// Versioned storage format.
//   v1: a bare array of applications (jobtrail 0.1)
//   v2: { version: 2, apps: [...] } with every app sanitised
// migrate() accepts anything that was ever stored and returns the current shape.
import { STATUSES } from './followup.js';
import { normalizeStatus } from './io.js';

export const SCHEMA_VERSION = 2;

// Each entry upgrades data from version N to N+1. Per-app cleanup happens in sanitize().
const MIGRATIONS = {
  1: (data) => ({ ...data, version: 2 }),
};

const empty = () => ({ version: SCHEMA_VERSION, apps: [] });

export function migrate(raw) {
  let data;
  if (Array.isArray(raw)) data = { version: 1, apps: raw };
  else if (raw && typeof raw === 'object' && Array.isArray(raw.apps)) data = { ...raw, version: Number(raw.version) || 1 };
  else return empty();
  // Data from a newer jobtrail is kept as-is rather than thrown away.
  while (data.version < SCHEMA_VERSION) data = MIGRATIONS[data.version](data);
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
