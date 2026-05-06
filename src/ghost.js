// Ghost job risk: signals that a posting isn't really being hired for.
// Each signal has a weight. The score is capped at 100 and always comes with the reasons.
import { daysBetween, todayISO } from './dates.js';

const EVERGREEN = [
  /talent (pool|community|pipeline|network)/i,
  /future (opportunit|opening|role)/i,
  /always (hiring|looking|accepting)/i,
  /evergreen/i,
  /general (application|interest)/i,
  /not (a|an) (current|active) (opening|vacancy)/i,
  /(keep|have) your (resume|cv|profile) on file/i,
  /express(ing)? (your )?interest/i,
];

const AGENCY = [/\bour client\b/i, /on behalf of (a|our) client/i, /confidential (company|client|employer)/i, /leading (company|organi[sz]ation) in the/i, /undisclosed (company|client)/i];

/** "£40k–£120k" / "40,000 - 120,000" / "₹10-40 LPA" -> [min, max] or null */
export function salaryRange(text) {
  const parts = [...String(text || '').matchAll(/(\d[\d,.]*)\s*(k|K|lpa|LPA|lakh)?/g)]
    .map((m) => ({ n: parseFloat(m[1].replace(/,/g, '')), k: /^k$/i.test(m[2] || '') }))
    .filter((p) => p.n > 0);
  if (parts.length < 2) return null;
  let [a, b] = parts;
  // "60–70k" means 60k–70k: a bare small number borrows the other side's "k".
  if (a.k !== b.k) {
    if (!a.k && a.n < 1000) a = { ...a, k: true };
    if (!b.k && b.n < 1000) b = { ...b, k: true };
  }
  const x = a.k ? a.n * 1000 : a.n;
  const y = b.k ? b.n * 1000 : b.n;
  return x <= y ? [x, y] : [y, x];
}

const VAGUE = [/fast[- ]paced/i, /rock ?star/i, /ninja/i, /wear (many|multiple) hats/i, /self[- ]starter/i, /various (duties|tasks)/i, /other duties as assigned/i];

/**
 * job: {
 *   postedOn? ('YYYY-MM-DD', preferred: the age keeps counting) or postedDaysAgo?, reposted? (bool), repostCount?, salaryListed? (bool),
 *   applicants?, recentLayoffs? (bool), description?, hiringManagerNamed? (bool),
 *   companyCareersPage? ('listed'|'missing'|'unknown')
 * }
 * returns { score 0-100, level 'low'|'medium'|'high', reasons: [{ text, weight }] }
 */
export function ghostScore(job, today = todayISO()) {
  const reasons = [];
  const add = (weight, text) => reasons.push({ weight, text });

  const age = job.postedOn ? Math.max(0, daysBetween(job.postedOn, today)) : num(job.postedDaysAgo);
  if (age != null) {
    if (age > 60) add(30, `Posted ${age} days ago. Most real roles fill or close within 30–45 days.`);
    else if (age > 30) add(15, `Posted ${age} days ago, which is older than usual.`);
  }

  const reposts = num(job.repostCount) ?? (job.reposted ? 1 : 0);
  if (reposts >= 2) add(25, `Reposted ${reposts} times, a common pattern for listings that never close.`);
  else if (reposts === 1) add(12, 'Reposted at least once.');

  const range = salaryRange(job.salary);
  if (range && range[1] >= range[0] * 2) add(10, `Salary range is very wide (${job.salary.trim()}), often a sign of a catch-all posting.`);

  // A salary you typed in means one was listed, whatever the checkbox says.
  const salaryKnown = /\d/.test(String(job.salary || ''));
  if (job.salaryListed === false && !salaryKnown) add(10, 'No salary range, which is required by law in many places for real openings.');

  const apps = num(job.applicants);
  if (apps != null && apps > 500) add(10, `${apps}+ applicants: even if real, the odds are long.`);

  if (job.recentLayoffs) add(15, 'Company had recent layoffs or a hiring freeze.');
  if (job.companyCareersPage === 'missing') add(20, "Not listed on the company's own careers page.");
  if (job.hiringManagerNamed) add(-10, 'A named hiring manager or recruiter makes it more likely to be real.');

  const d = job.description || '';
  if (d) {
    const ever = EVERGREEN.filter((re) => re.test(d));
    if (ever.length) add(25, `Description reads like a talent-pool posting ("${matchText(d, ever[0])}").`);
    if (AGENCY.some((re) => re.test(d))) add(12, 'Posted by a recruiter for an unnamed client. The role may not exist yet.');
    const vague = VAGUE.filter((re) => re.test(d));
    if (vague.length >= 2) add(8, 'Description is heavy on buzzwords and light on specifics.');
    const words = d.trim().split(/\s+/).length;
    if (words < 80) add(8, `Very short description (${words} words).`);
  }

  const score = Math.max(0, Math.min(100, reasons.reduce((s, r) => s + r.weight, 0)));
  const level = score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  return { score, level, reasons: reasons.sort((a, b) => b.weight - a.weight) };
}

function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function matchText(text, re) {
  const m = re.exec(text);
  return m ? m[0] : '';
}
