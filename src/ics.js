// Calendar (.ics) export for interviews, so they live in the calendar people already use.
import { todayISO, dayNumber } from './dates.js';

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line) => line.match(/.{1,74}/g).join('\r\n ');
const compact = (s) => s.replace(/[-:]/g, '');

function stamp(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Upcoming interviews (today or later), soonest first. */
export function upcomingInterviews(apps, today = todayISO()) {
  return apps
    .filter((a) => a.nextInterview && dayNumber(a.nextInterview) >= dayNumber(today))
    .sort((a, b) => a.nextInterview.localeCompare(b.nextInterview));
}

/**
 * Timed interviews use floating local time (no Z): 14:00 means 14:00 wherever you are,
 * which is what you typed. Date-only ones become all-day events.
 */
export function interviewsIcs(apps, { now = new Date(), durationMinutes = 60 } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jobtrail//interviews//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Interviews (jobtrail)'];
  for (const a of apps) {
    const iv = a.nextInterview;
    const timed = iv.length >= 16;
    let start;
    let end;
    if (timed) {
      const [d, t] = [iv.slice(0, 10), iv.slice(11, 16)];
      const startDate = new Date(`${d}T${t}:00Z`);
      const endDate = new Date(startDate.getTime() + durationMinutes * 60000);
      start = `DTSTART:${compact(d)}T${compact(t)}00`;
      end = `DTEND:${endDate.toISOString().slice(0, 10).replace(/-/g, '')}T${endDate.toISOString().slice(11, 16).replace(':', '')}00`;
    } else {
      const d = iv.slice(0, 10);
      const next = new Date((dayNumber(d) + 1) * 86400000).toISOString().slice(0, 10);
      start = `DTSTART;VALUE=DATE:${compact(d)}`;
      end = `DTEND;VALUE=DATE:${compact(next)}`;
    }
    const details = [a.interviewNote, a.contactName && `Contact: ${a.contactName}${a.contactEmail ? ` <${a.contactEmail}>` : ''}`, a.url].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${a.id}-${compact(iv)}@jobtrail`,
      `DTSTAMP:${stamp(now)}`,
      start,
      end,
      `SUMMARY:${esc(`Interview: ${a.role} at ${a.company}`)}`,
      ...(details ? [`DESCRIPTION:${esc(details)}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`Interview with ${a.company}`)}`,
      `TRIGGER:${timed ? '-PT1H' : '-PT15H'}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
