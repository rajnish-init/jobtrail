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

test('sortApps by each column with a stable newest-first tiebreak', async () => {
  const { sortApps } = await import('../src/view.js');
  const list = [
    { role: 'b', company: 'X', status: 'offer', appliedOn: '2026-05-01', s: 10 },
    { role: 'a', company: 'Y', status: 'applied', appliedOn: '2026-05-03', s: 80 },
    { role: 'c', company: 'Z', status: 'applied', appliedOn: '2026-05-02', s: 40 },
  ];
  const names = (o) => sortApps(list, o).map((a) => a.role).join('');
  assert.equal(names({ key: 'applied', dir: 'desc' }), 'acb');
  assert.equal(names({ key: 'role', dir: 'asc' }), 'abc');
  assert.equal(names({ key: 'status', dir: 'asc' }), 'acb');
  assert.equal(names({ key: 'ghost', dir: 'desc', scoreOf: (a) => a.s }), 'acb');
  assert.equal(list[0].role, 'b', 'does not mutate input');
});

test('stageSince prefers history, then response date, then applied date', async () => {
  const { stageSince } = await import('../src/view.js');
  assert.equal(stageSince({ status: 'interviewing', history: [{ on: '2026-05-01', type: 'created', to: 'applied' }, { on: '2026-05-09', type: 'status', to: 'interviewing' }] }), '2026-05-09');
  assert.equal(stageSince({ status: 'screening', respondedOn: '2026-05-05', appliedOn: '2026-05-01' }), '2026-05-05');
  assert.equal(stageSince({ status: 'applied', appliedOn: '2026-05-01' }), '2026-05-01');
});

test('boardColumns groups open stages and lumps closed ones together', async () => {
  const { boardColumns } = await import('../src/view.js');
  const cols = boardColumns([{ status: 'saved' }, { status: 'offer' }, { status: 'ghosted' }, { status: 'rejected' }]);
  assert.deepEqual(Object.keys(cols), ['saved', 'applied', 'screening', 'interviewing', 'offer', 'closed']);
  assert.equal(cols.closed.length, 2);
});

test('sorting by ghost score calls the scorer once per application', async () => {
  const { sortApps } = await import('../src/view.js');
  const list = Array.from({ length: 200 }, (_, i) => ({ id: i, s: (i * 37) % 101, appliedOn: '2026-05-01' }));
  let calls = 0;
  const out = sortApps(list, { key: 'ghost', dir: 'desc', scoreOf: (a) => (calls++, a.s) });
  assert.equal(calls, 200);
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].s >= out[i].s);
});
