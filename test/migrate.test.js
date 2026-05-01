import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, sanitize, SCHEMA_VERSION } from '../src/migrate.js';

test('v1 bare arrays are wrapped and kept', () => {
  const out = migrate([{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', followUps: [] }]);
  assert.equal(out.version, SCHEMA_VERSION);
  assert.equal(out.apps[0].company, 'Acme');
});

test('garbage input gives an empty, valid store', () => {
  for (const bad of [null, 42, 'x', { apps: 'nope' }]) assert.deepEqual(migrate(bad), { version: SCHEMA_VERSION, apps: [] });
});

test('sanitize repairs hand-edited or old records', () => {
  const a = sanitize({ company: 7, status: 'Interview', followUps: 'yesterday', ghost: 'x' });
  assert.equal(a.company, '7');
  assert.equal(a.role, '');
  assert.equal(a.status, 'interviewing');
  assert.deepEqual(a.followUps, []);
  assert.ok(a.id);
  assert.equal(a.ghost, undefined);
  assert.equal(sanitize({ status: '???', appliedOn: '2026-01-01' }).status, 'applied');
  assert.equal(sanitize(null), null);
});

test('data from a newer version is not discarded', () => {
  const out = migrate({ version: 99, apps: [{ id: 'z', company: 'Z', role: 'R', status: 'offer', future: true }], settings: { x: 1 } });
  assert.equal(out.version, 99);
  assert.equal(out.apps[0].future, true);
  assert.deepEqual(out.settings, { x: 1 });
});

test('v2 postedDaysAgo becomes a postedOn date anchored on when it was entered', () => {
  const out = migrate({ version: 2, apps: [
    { id: 'a', company: 'A', role: 'R', status: 'applied', savedOn: '2026-05-01', followUps: [], ghost: { postedDaysAgo: 10, salaryListed: false } },
    { id: 'b', company: 'B', role: 'R', status: 'applied', followUps: [], ghost: { postedDaysAgo: '3' } },
    { id: 'c', company: 'C', role: 'R', status: 'applied', followUps: [] },
  ] }, '2026-06-05');
  assert.deepEqual(out.apps[0].ghost, { salaryListed: false, postedOn: '2026-04-21' });
  assert.deepEqual(out.apps[1].ghost, { postedOn: '2026-06-02' });
  assert.equal(out.apps[2].ghost, undefined);
});
