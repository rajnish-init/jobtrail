// A plain-text (Markdown) summary of the last 7 days.
import { addDays, daysBetween, todayISO } from './dates.js';
import { agenda } from './followup.js';

const within = (d, from, to) => d && daysBetween(from, d) >= 0 && daysBetween(d, to) >= 0;
const line = (a) => `- ${a.role} at ${a.company}${a.source ? ` (${a.source})` : ''}`;

export function weeklyReport(apps, today = todayISO(), rules) {
  const from = addDays(today, -6);
  const applied = apps.filter((a) => within(a.appliedOn, from, today));
  const replies = apps.filter((a) => within(a.respondedOn, from, today));
  const followUps = apps.filter((a) => (a.followUps || []).some((d) => within(d, from, today)));
  const upcoming = apps
    .filter((a) => a.nextInterview && daysBetween(today, a.nextInterview) >= 0 && daysBetween(today, a.nextInterview) <= 7)
    .sort((a, b) => a.nextInterview.localeCompare(b.nextInterview));
  const due = agenda(apps, new Date(`${today}T12:00:00`), rules);

  const out = [`# Job search: ${from} to ${today}`, ''];
  out.push(`**${applied.length}** applications sent, **${replies.length}** replies, **${followUps.length}** follow-ups sent.`, '');
  if (applied.length) out.push('## Applied', ...applied.map(line), '');
  if (replies.length) out.push('## Replies', ...replies.map((a) => `${line(a)}: now ${a.status}`), '');
  if (upcoming.length) out.push('## Interviews coming up', ...upcoming.map((a) => `${line(a)}: ${a.nextInterview.replace('T', ' ')}`), '');
  if (due.length) out.push('## To do', ...due.map(({ app, action }) => `${line(app)}: ${action.text}`), '');
  return out.join('\n').trimEnd() + '\n';
}
