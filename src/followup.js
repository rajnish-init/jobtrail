// What should you do about each application today?

export const STATUSES = ['saved', 'applied', 'screening', 'interviewing', 'offer', 'rejected', 'ghosted', 'withdrawn'];
export const CLOSED = new Set(['offer', 'rejected', 'ghosted', 'withdrawn']);

import { daysBetween, dayNumber, addDays, todayISO } from './dates.js';

export { daysBetween };

/**
 * app: { id, company, role, status, appliedOn, lastContactOn, followUps: [dateStr], contactName }
 * Returns null or { kind, urgency (0-3), text, template }
 */
/** Days of silence before each nudge. Users can change these in Settings. */
export const DEFAULT_RULES = {
  firstFollowUp: 7, // after applying
  nextFollowUp: 7, // after each follow-up
  ghostAfter: 14, // after the last follow-up, suggest marking as ghosted
  maxFollowUps: 2,
  interviewCheckIn: 5, // after an interview or recruiter call
  staleSaved: 5, // saved but not applied
};

export function nextAction(app, today = new Date(), rules = DEFAULT_RULES) {
  const r = { ...DEFAULT_RULES, ...rules };
  if (app.status === 'offer' && app.offerDeadline) {
    const left = daysBetween(today, app.offerDeadline);
    if (left < 0) return null;
    const when = left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;
    if (left <= 3) return { kind: 'decide', urgency: 3, text: `Offer deadline ${when}. Decide, or ask for more time.` };
    if (left <= 7) return { kind: 'decide', urgency: 1, text: `Offer deadline ${when}.` };
    return null;
  }
  if (CLOSED.has(app.status)) return null;

  if (app.status === 'saved') {
    if (app.applyBy) {
      const left = daysBetween(today, app.applyBy);
      if (left >= 0 && left <= 3) return { kind: 'apply', urgency: 3, text: `Applications close ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}.` };
      if (left < 0) return { kind: 'apply', urgency: 1, text: `The apply-by date passed ${-left} day${left === -1 ? '' : 's'} ago. Archive it, or apply anyway.` };
    }
    if (!app.savedOn) return null;
    const d = daysBetween(app.savedOn, today);
    if (d >= r.staleSaved) return { kind: 'apply', urgency: 1, text: `Saved ${d} days ago. Apply or archive it.` };
    return null;
  }

  // Interviews: prep reminders before, and no nagging while one is coming up.
  const iv = app.nextInterview && /^\d{4}-\d{2}-\d{2}/.test(app.nextInterview) ? app.nextInterview : null;
  if (iv) {
    const until = daysBetween(today, iv);
    const at = iv.length > 10 ? ` at ${iv.slice(11, 16)}` : '';
    const what = app.interviewNote ? ` (${app.interviewNote})` : '';
    if (until === 0) return { kind: 'interview', urgency: 3, text: `Interview today${at}${what}. Re-read the job description and your notes.` };
    if (until === 1) return { kind: 'interview', urgency: 3, text: `Interview tomorrow${at}${what}. Prepare questions to ask them.` };
    if (until > 1 && until <= 3) return { kind: 'interview', urgency: 2, text: `Interview in ${until} days${at}${what}.` };
    if (until > 3) return null;
  }

  const last = latest([app.lastContactOn, app.appliedOn, iv && iv.slice(0, 10), ...(app.followUps || [])]);
  if (!last) return null;
  const quiet = daysBetween(last, today);
  const nudges = (app.followUps || []).length;

  if (app.status === 'applied') {
    if (nudges === 0 && quiet >= r.firstFollowUp) return act('follow-up', 2, `No reply ${quiet} days after applying. Send a short follow-up.`, 'first', app);
    if (nudges > 0 && nudges < r.maxFollowUps && quiet >= r.nextFollowUp) return act('follow-up', 2, `Still quiet ${quiet} days after your follow-up.${nudges === r.maxFollowUps - 1 ? ' One last nudge.' : ''}`, 'second', app);
    if (nudges >= r.maxFollowUps && quiet >= r.ghostAfter) return { kind: 'close', urgency: 1, text: `${quiet} days of silence after ${nudges} follow-ups. Mark it as ghosted and move on.` };
    return null;
  }

  if (app.status === 'screening' || app.status === 'interviewing') {
    // Only follow-ups sent since they first responded count at this stage.
    const since = app.respondedOn;
    const stageNudges = since ? (app.followUps || []).filter((d) => daysBetween(since, d) >= 0).length : nudges;
    if (quiet >= r.interviewCheckIn && stageNudges === 0) return act('follow-up', 3, `${quiet} days since your last conversation. Ask about next steps.`, 'interview', app);
    if (quiet >= r.nextFollowUp) return act('follow-up', 2, `${quiet} days without news after an interview. Check in again.`, 'interview', app);
  }
  return null;
}

function act(kind, urgency, text, template, app) {
  return { kind, urgency, text, template: followUpEmail(template, app) };
}

function latest(dates) {
  const ds = dates.filter(Boolean);
  if (!ds.length) return null;
  return ds.reduce((a, b) => (dayNumber(b) > dayNumber(a) ? b : a));
}

export function followUpEmail(kind, app) {
  const hi = app.contactName ? `Hi ${app.contactName.split(' ')[0]},` : 'Hi,';
  const role = app.role || 'the role';
  const co = app.company || 'your team';
  if (kind === 'interview') {
    return {
      subject: `Following up: ${role} interview`,
      body: `${hi}\n\nThanks again for taking the time to talk with me about the ${role} role. I enjoyed learning more about ${co} and I'm still very interested.\n\nIs there an update on next steps or timing? Happy to send anything else that would help.\n\nBest,\n`,
    };
  }
  if (kind === 'second') {
    return {
      subject: `Re: ${role} application`,
      body: `${hi}\n\nI wanted to follow up once more on my application for ${role}. If the role has been filled or put on hold, I'd appreciate knowing either way so I can plan accordingly.\n\nThanks for your time,\n`,
    };
  }
  return {
    subject: `${role} application: following up`,
    body: `${hi}\n\nI applied for the ${role} position at ${co} recently and wanted to check in on its status. I'm excited about the role, and my experience lines up well with what you're looking for.\n\nWould you be able to share where things stand in the process?\n\nBest,\n`,
  };
}

/** Pipeline stats so you can see what's working. */
/** Did this application ever reach `stage`? Uses history, so a later rejection doesn't erase it. */
export function reached(app, stage) {
  const order = ['screening', 'interviewing', 'offer'];
  const at = order.indexOf(stage);
  if (order.indexOf(app.status) >= at) return true;
  if (stage === 'interviewing' && (app.interviewed || app.nextInterview)) return true;
  return (app.history || []).some((e) => order.indexOf(e.to) >= at || (e.type === 'interview' && at <= 1));
}

/**
 * For closed applications: how far did they get? Tells you whether the problem is
 * getting replies (resume, targeting) or converting interviews.
 */
export function outcomes(apps) {
  const out = { 'No reply': 0, 'After a reply': 0, 'After interviewing': 0 };
  for (const a of apps) {
    if (!['rejected', 'ghosted', 'withdrawn'].includes(a.status) || !a.appliedOn) continue;
    if (reached(a, 'interviewing')) out['After interviewing']++;
    else if (a.respondedOn || reached(a, 'screening')) out['After a reply']++;
    else out['No reply']++;
  }
  return out;
}

export function stats(apps, today = new Date()) {
  const sent = apps.filter((a) => a.appliedOn);
  const responded = sent.filter((a) => a.respondedOn || ['screening', 'interviewing', 'offer', 'rejected'].includes(a.status));
  const interviews = sent.filter((a) => reached(a, 'interviewing'));
  const ghosted = sent.filter((a) => a.status === 'ghosted');
  const responseDays = responded.filter((a) => a.respondedOn).map((a) => daysBetween(a.appliedOn, a.respondedOn));

  const offers = sent.filter((a) => reached(a, 'offer'));
  const bySource = {};
  const labels = {};
  for (const a of sent) {
    const s = (a.source || 'other').trim().toLowerCase() || 'other';
    // Group case-insensitively, but label with the spelling the user typed first.
    bySource[s] ??= { sent: 0, responded: 0 };
    if (!labels[s]) labels[s] = (a.source || '').trim() || 'Other';
    bySource[s].sent++;
    if (responded.includes(a)) bySource[s].responded++;
    if (interviews.includes(a)) bySource[s].interviews = (bySource[s].interviews || 0) + 1;
  }

  const weekAgo = addDays(todayISO(today), -6);
  return {
    sent: sent.length,
    thisWeek: sent.filter((a) => daysBetween(weekAgo, a.appliedOn) >= 0).length,
    responseRate: sent.length ? responded.length / sent.length : 0,
    interviewRate: sent.length ? interviews.length / sent.length : 0,
    ghostRate: sent.length ? ghosted.length / sent.length : 0,
    medianDaysToResponse: median(responseDays),
    funnel: { sent: sent.length, responded: responded.length, interviews: interviews.length, offers: offers.length },
    bySource,
    sourceLabels: labels,
  };
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The next thing that will need you, looking up to `horizon` days ahead. */
export function nextUp(apps, today = new Date(), rules = DEFAULT_RULES, horizon = 14) {
  const base = todayISO(today);
  for (let d = 1; d <= horizon; d++) {
    const day = addDays(base, d);
    const [first] = agenda(apps, new Date(`${day}T12:00:00`), rules);
    if (first) return { ...first, on: day, inDays: d };
  }
  return null;
}

/** Within the same urgency: soonest interview or deadline first, then whoever has waited longest. */
function waitKey(app) {
  const dated = app.nextInterview || app.offerDeadline || app.applyBy;
  if (dated) return dayNumber(dated) - 100000; // dated items before open-ended waits
  const last = latest([app.lastContactOn, app.appliedOn, app.savedOn, ...(app.followUps || [])]);
  return last ? dayNumber(last) : 0;
}

/** Applications that need something from you today, most urgent first. */
export function agenda(apps, today = new Date(), rules = DEFAULT_RULES) {
  return apps
    .filter((app) => !app.snoozedUntil || daysBetween(today, app.snoozedUntil) <= 0)
    .map((app) => ({ app, action: nextAction(app, today, rules) }))
    .filter((x) => x.action)
    .sort((a, b) => b.action.urgency - a.action.urgency || waitKey(a.app) - waitKey(b.app));
}
