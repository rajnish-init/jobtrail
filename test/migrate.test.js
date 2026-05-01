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
