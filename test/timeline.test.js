import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeline } from '../src/timeline.js';

test('timeline lists history newest first with readable text', () => {
  const t = timeline({ history: [
    { on: '2026-06-01', type: 'created', to: 'applied' },
    { on: '2026-06-03', type: 'status', from: 'applied', to: 'screening' },
    { on: '2026-06-03', type: 'note', text: 'Recruiter call booked' },
  ] });
  assert.deepEqual(t.map((e) => e.text), ['Recruiter call booked', 'Moved to screening', 'Added as applied']);
});

test('older records without history get entries from their dates', () => {
  const t = timeline({ savedOn: '2026-05-01', appliedOn: '2026-05-02', followUps: ['2026-05-10'], respondedOn: '2026-05-12' });
  assert.deepEqual(t.map((e) => `${e.on} ${e.text}`), ['2026-05-12 First response', '2026-05-10 Followed up', '2026-05-02 Applied', '2026-05-01 Saved to the list']);
});

test('past interviews appear in the timeline', () => {
  const t = timeline({ history: [{ on: '2026-06-01', type: 'interview', text: 'Recruiter screen' }] });
  assert.equal(t[0].text, 'Interview: Recruiter screen');
});
