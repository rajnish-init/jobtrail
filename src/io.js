// Import/export so your data is never locked in.
import { STATUSES } from './followup.js';
import { migrate, SCHEMA_VERSION } from './migrate.js';

// Words people (and other trackers) use for each stage.
const STATUS_WORDS = [
  ['saved', /^(saved|wishlist|wish ?list|bookmarked|interested|to ?apply|todo|planned|backlog)$/],
  ['applied', /^(applied|submitted|sent|application sent|pending|in review|under review|waiting)$/],
  ['screening', /^(screen(ing)?|phone ?screen|recruiter ?(call|screen)|hr ?(call|screen)|assessment|take ?home|oa|online assessment)$/],
  ['interviewing', /^(interview(s|ing|ed)?|on ?site|final( round)?|technical( interview)?|panel|2nd round|second round)$/],
  ['offer', /^(offer(ed)?|accepted|hired|offer received)$/],
  ['rejected', /^(rejected|rejection|declined|denied|not selected|no|unsuccessful|closed)$/],
  ['ghosted', /^(ghosted|no (response|reply)|silent|never heard back)$/],
  ['withdrawn', /^(withdrawn|withdrew|archived|not interested|passed)$/],
];

/** Map a free-text status to one of STATUSES, or null if it isn't recognised. */
export function normalizeStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  if (STATUSES.includes(s)) return s;
  for (const [status, re] of STATUS_WORDS) if (re.test(s)) return status;
  return null;
}

const FIELDS = ['company', 'role', 'status', 'source', 'url', 'savedOn', 'appliedOn', 'respondedOn', 'lastContactOn', 'applyBy', 'nextInterview', 'interviewNote', 'offerDeadline', 'contactName', 'contactEmail', 'location', 'workMode', 'salary', 'notes'];

// Spreadsheet apps run cells starting with = + - @ as formulas, so text pasted from a job
// posting could execute (CSV injection). A leading apostrophe makes them plain text.
const FORMULA = /^[=+\-@\t\r]/;
export const defuse = (s) => (FORMULA.test(s) ? `'${s}` : s);

const q = (v) => {
  const s = typeof v === 'number' ? String(v) : defuse(v == null ? '' : String(v));
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** scoreOf: optional (app) => ghost score, added as a read-only column for spreadsheet users. */
export function toCsv(apps, { scoreOf } = {}) {
  const header = [...FIELDS, 'followUps', ...(scoreOf ? ['ghostRisk'] : [])];
  const rows = apps.map((a) => [...FIELDS.map((f) => q(a[f])), q((a.followUps || []).join(' ')), ...(scoreOf ? [q(scoreOf(a))] : [])].join(','));
  return [header.join(','), ...rows].join('\n') + '\n';
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Accepts our own export or a hand-made spreadsheet with at least Company and Role columns. */
export function fromCsv(text, newId = () => Math.random().toString(36).slice(2)) {
  const [header, ...rows] = parseCsv(text.replace(/^﻿/, ''));
  if (!header) return [];
  const norm = header.map((h) => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const alias = {
    // Includes the column names used by Huntr, Teal and Simplify exports.
    company: ['company', 'companyname', 'employer', 'organisation', 'organization', 'employername'],
    role: ['role', 'title', 'jobtitle', 'position', 'jobposition', 'jobname'],
    status: ['status', 'stage', 'list', 'applicationstatus', 'pipeline'],
    source: ['source', 'via', 'board', 'platform', 'jobboard'],
    url: ['url', 'link', 'joblink', 'joburl', 'postingurl', 'jobpostingurl'],
    appliedOn: ['appliedon', 'applied', 'dateapplied', 'applieddate', 'applicationdate', 'date'],
    savedOn: ['savedon', 'datesaved', 'datecreated', 'createdat', 'datebookmarked'],
    respondedOn: ['respondedon', 'responsedate'],
    lastContactOn: ['lastcontacton', 'lastcontact'],
    contactName: ['contactname', 'contact', 'recruiter'],
    contactEmail: ['contactemail', 'email', 'recruiteremail'],
    location: ['location', 'city', 'place'],
    workMode: ['workmode', 'remote', 'worktype', 'arrangement'],
    salary: ['salary', 'pay', 'compensation'],
    notes: ['notes', 'note', 'comments'],
    followUps: ['followups'],
    applyBy: ['applyby', 'deadline', 'closingdate'],
    nextInterview: ['nextinterview', 'interviewdate', 'interview'],
    interviewNote: ['interviewnote', 'interviewdetails'],
    offerDeadline: ['offerdeadline'],
  };
  const idx = {};
  for (const [k, names] of Object.entries(alias)) idx[k] = norm.findIndex((h) => names.includes(h));
  if (idx.company < 0 || idx.role < 0) throw new Error('The CSV needs at least "Company" and "Role" columns.');
  return rows.map((r) => {
    // Undo our own formula guard on the way back in.
    const get = (k) => (idx[k] >= 0 ? (r[idx[k]] || '').trim().replace(/^'(?=[=+\-@])/, '') : '');
    const status = normalizeStatus(get('status'));
    return {
      id: newId(),
      company: get('company'),
      role: get('role'),
      status: status || (get('appliedOn') ? 'applied' : 'saved'),
      source: get('source'),
      url: get('url'),
      appliedOn: isoDate(get('appliedOn')),
      ...(isoDate(get('savedOn')) ? { savedOn: isoDate(get('savedOn')) } : {}),
      respondedOn: isoDate(get('respondedOn')),
      lastContactOn: isoDate(get('lastContactOn')),
      contactName: get('contactName'),
      contactEmail: get('contactEmail'),
      location: get('location'),
      workMode: workMode(get('workMode')),
      salary: get('salary'),
      notes: get('notes'),
      followUps: get('followUps').split(/\s+/).filter(Boolean),
      applyBy: isoDate(get('applyBy')),
      nextInterview: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(get('nextInterview')) ? get('nextInterview').slice(0, 16) : isoDate(get('nextInterview')),
      interviewNote: get('interviewNote'),
      offerDeadline: isoDate(get('offerDeadline')),
    };
  });
}

// Spreadsheet dates: 2026-05-01, 01/05/2026 (day first unless that's impossible),
// 5/13/2026, "May 1, 2026", "1 May 2026". Returned as the same calendar day: never shifted by
// time zone (new Date("May 1, 2026").toISOString() is 30 April anywhere east of UTC).
function workMode(s) {
  s = s.toLowerCase();
  if (/hybrid/.test(s)) return 'hybrid';
  if (/^(yes|true|remote|wfh|fully remote)/.test(s)) return 'remote';
  if (/^(no|false|on.?site|office|in.?person)/.test(s)) return 'onsite';
  return '';
}

export function isoDate(s) {
  s = String(s ?? '').trim();
  if (!s) return '';
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return ymd(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) {
    let [a, b] = [+m[1], +m[2]];
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return b > 12 ? ymd(y, a, b) : ymd(y, b, a); // MM/DD only when DD/MM can't be right
  }
  const d = new Date(s);
  return isNaN(d) ? '' : ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function ymd(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Full-fidelity backup: everything jobtrail knows, including ghost checks and history. */
export function toBackup(apps, now = new Date(), settings = undefined) {
  return JSON.stringify({ app: 'jobtrail', version: SCHEMA_VERSION, exportedAt: now.toISOString(), settings, apps }, null, 2) + '\n';
}

export function fromBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  if (!Array.isArray(data) && data?.app !== 'jobtrail') throw new Error("That doesn't look like a jobtrail backup.");
  return migrate(data).apps;
}

/** Settings stored in a backup, if any. */
export function settingsFromBackup(text) {
  try {
    const s = JSON.parse(text)?.settings;
    return s && typeof s === 'object' ? s : null;
  } catch {
    return null;
  }
}

/** Merge restored apps into the current list: same id replaces, new ids are added. */
export function mergeById(current, incoming) {
  const byId = new Map(current.map((a) => [a.id, a]));
  let added = 0;
  let updated = 0;
  for (const a of incoming) {
    if (byId.has(a.id)) updated++;
    else added++;
    byId.set(a.id, a);
  }
  return { apps: [...byId.values()], added, updated };
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Same company + role + applied date = same application, however it's capitalised. */
/** Existing application for the same company and role, if any (ignores dates and case). */
export function findSimilar(apps, { company, role }, exceptId = null) {
  const c = norm(company);
  const r = norm(role);
  if (!c || !r) return null;
  return apps.find((a) => a.id !== exceptId && norm(a.company) === c && norm(a.role) === r) || null;
}

export const dedupeKey = (a) => `${norm(a.company)}|${norm(a.role)}|${a.appliedOn || ''}`;

/** Drop incoming rows that already exist (or repeat within the file). */
export function withoutDuplicates(current, incoming) {
  const seen = new Set(current.map(dedupeKey));
  const fresh = [];
  for (const a of incoming) {
    const k = dedupeKey(a);
    if (seen.has(k)) continue;
    seen.add(k);
    fresh.push(a);
  }
  return { fresh, skipped: incoming.length - fresh.length };
}
