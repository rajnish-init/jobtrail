// Calendar-date helpers. jobtrail stores dates as 'YYYY-MM-DD' strings meaning a day on
// the user's own calendar, so "today" must come from local time, not UTC. (In IST,
// new Date().toISOString() gives yesterday's date until 05:30 every morning.)

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date of `now` as YYYY-MM-DD. */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Day index for a 'YYYY-MM-DD' string (as written) or a Date (local calendar day). */
export function dayNumber(x) {
  if (typeof x === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY;
    x = new Date(x);
  }
  const d = x instanceof Date ? x : new Date(x);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
}

export function daysBetween(a, b) {
  return Math.round(dayNumber(b) - dayNumber(a));
}

export function addDays(iso, n) {
  const d = new Date((dayNumber(iso) + n) * DAY);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isISODate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
}
