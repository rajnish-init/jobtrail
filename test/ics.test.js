import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upcomingInterviews, interviewsIcs } from '../src/ics.js';

const apps = [
  { id: 'a', company: 'Acme, Inc', role: 'Dev', nextInterview: '2026-06-10T14:30', interviewNote: 'Panel; bring laptop', contactName: 'Sam', contactEmail: 's@acme.test' },
  { id: 'b', company: 'Globex', role: 'QA', nextInterview: '2026-06-08' },
  { id: 'c', company: 'Old', role: 'PM', nextInterview: '2026-06-01T10:00' },
  { id: 'd', company: 'None', role: 'PM' },
];

test('upcomingInterviews keeps today and later, soonest first', () => {
  assert.deepEqual(upcomingInterviews(apps, '2026-06-05').map((a) => a.id), ['b', 'a']);
});

test('interviewsIcs writes timed and all-day events with alarms', () => {
  const ics = interviewsIcs(upcomingInterviews(apps, '2026-06-05'), { now: new Date('2026-06-05T00:00:00Z') });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20260610T143000\r\nDTEND:20260610T153000\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260608\r\nDTEND;VALUE=DATE:20260609\r\n/);
  assert.match(ics, /SUMMARY:Interview: Dev at Acme\\, Inc/);
  assert.match(ics, /DESCRIPTION:Panel\\; bring laptop\\nContact: Sam <s@acme.test>/);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2);
  for (const line of ics.split('\r\n')) assert.ok(line.length <= 75, line);
});
