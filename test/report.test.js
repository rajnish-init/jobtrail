import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weeklyReport } from '../src/report.js';

test('weekly report summarises the last 7 days', () => {
  const apps = [
    { company: 'Acme', role: 'Dev', source: 'LinkedIn', status: 'applied', appliedOn: '2026-06-03', followUps: [] },
    { company: 'Globex', role: 'QA', status: 'interviewing', appliedOn: '2026-05-20', respondedOn: '2026-06-02', nextInterview: '2026-06-09T10:00', followUps: ['2026-06-01'] },
    { company: 'Old', role: 'PM', status: 'applied', appliedOn: '2026-05-01', followUps: [] },
  ];
  const r = weeklyReport(apps, '2026-06-05');
  assert.match(r, /^# Job search: 2026-05-30 to 2026-06-05/);
  assert.match(r, /\*\*1\*\* applications sent, \*\*1\*\* replies, \*\*1\*\* follow-ups sent/);
  assert.match(r, /## Applied\n- Dev at Acme \(LinkedIn\)/);
  assert.match(r, /## Replies\n- QA at Globex: now interviewing/);
  assert.match(r, /## Interviews coming up\n- QA at Globex: 2026-06-09 10:00/);
  assert.match(r, /## To do\n- PM at Old: /);
  assert.doesNotMatch(r, /## Applied[\s\S]*PM at Old[\s\S]*## Replies/);
});
