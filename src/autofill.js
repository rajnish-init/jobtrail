// Guess company and source from a job link, so pasting a URL fills in the boring parts.

const pretty = (slug) =>
  decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

// [host pattern, how to find the company slug, ATS name (for reference)]
const ATS = [
  [/(^|\.)greenhouse\.io$/, (u) => u.searchParams.get('for') || u.pathname.split('/')[1], 'Greenhouse'],
  [/^jobs\.lever\.co$/, (u) => u.pathname.split('/')[1], 'Lever'],
  [/^jobs\.ashbyhq\.com$/, (u) => u.pathname.split('/')[1], 'Ashby'],
  [/^(apply|jobs)\.workable\.com$/, (u) => u.pathname.split('/')[1], 'Workable'],
  [/^jobs\.smartrecruiters\.com$/, (u) => u.pathname.split('/')[1], 'SmartRecruiters'],
  [/\.myworkdayjobs\.com$/, (u) => u.hostname.split('.')[0], 'Workday'],
  [/\.recruitee\.com$/, (u) => u.hostname.split('.')[0], 'Recruitee'],
  [/\.bamboohr\.com$/, (u) => u.hostname.split('.')[0], 'BambooHR'],
  [/\.teamtailor\.com$/, (u) => u.hostname.split('.')[0], 'Teamtailor'],
];

const BOARDS = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)indeed\.[a-z.]+$/, 'Indeed'],
  [/(^|\.)wellfound\.com$|(^|\.)angel\.co$/, 'Wellfound'],
  [/(^|\.)glassdoor\.[a-z.]+$/, 'Glassdoor'],
  [/(^|\.)naukri\.com$/, 'Naukri'],
  [/(^|\.)ycombinator\.com$/, 'YC Work at a Startup'],
  [/(^|\.)otta\.com$|(^|\.)welcometothejungle\.com$/, 'Welcome to the Jungle'],
];

/** Returns { company?, source? } guessed from a job URL. */
export function fromJobUrl(raw) {
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return {};
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  for (const [re, slugOf] of ATS) {
    if (re.test(host)) {
      const slug = slugOf(u);
      const generic = ['embed', 'job', 'jobs', 'careers', 'en-us'];
      return { ...(slug && !generic.includes(slug.toLowerCase()) ? { company: pretty(slug) } : {}), source: 'Company site' };
    }
  }
  for (const [re, source] of BOARDS) if (re.test(host)) return { source };
  // careers.acme.com / acme.com/careers -> Acme, from the company's own site
  const parts = host.split('.');
  if (parts.length >= 2 && /careers?|jobs?/.test(host + u.pathname)) {
    const name = parts.length > 2 && /^(careers?|jobs?|apply|boards?)$/.test(parts[0]) ? parts[1] : parts[0];
    return { company: pretty(name), source: 'Company site' };
  }
  return {};
}
