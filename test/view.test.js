import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, filterApps } from '../src/view.js';

const apps = [
  { company: 'Nestlé', role: 'Data Engineer', status: 'applied', source: 'LinkedIn' },
  { company: 'Globex', role: 'Platform Engineer', status: 'rejected', contactName: 'Priya Shah' },
  { company: 'Hooli', role: 'SRE', status: 'saved', notes: 'remote ok' },
];

test('matches is case- and accent-insensitive and needs every word', () => {
  assert.ok(matches(apps[0], 'nestle data'));
  assert.ok(matches(apps[0], 'LINKEDIN'));
  assert.ok(!matches(apps[0], 'nestle platform'));
  assert.ok(matches(apps[1], 'priya'));
  assert.ok(matches(apps[2], '  '));
});

test('filterApps combines status group and query', () => {
  assert.deepEqual(filterApps(apps, { group: 'open', query: 'engineer' }).map((a) => a.company), ['Nestlé']);
  assert.deepEqual(filterApps(apps, { group: 'all', query: 'engineer' }).map((a) => a.company), ['Nestlé', 'Globex']);
  assert.deepEqual(filterApps(apps, { group: 'closed' }).map((a) => a.company), ['Globex']);
  assert.deepEqual(filterApps(apps, { group: 'saved' }).map((a) => a.company), ['Hooli']);
});

test('groupCounts', async () => {
  const { groupCounts } = await import('../src/view.js');
  assert.deepEqual(groupCounts(apps), { open: 2, all: 3, closed: 1, applied: 1, rejected: 1, saved: 1 });
});
