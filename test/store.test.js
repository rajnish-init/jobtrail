import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';
import { SCHEMA_VERSION } from '../src/migrate.js';

export function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: (k) => JSON.parse(m.get(k)),
  };
}

const clock = () => new Date(2026, 5, 3, 10, 0); // 3 June 2026, local

test('add fills in defaults and persists', () => {
  const storage = memoryStorage();
  const s = createStore({ storage, clock });
  const a = s.add({ company: 'Acme', role: 'Dev' });
  assert.equal(a.status, 'applied');
  assert.equal(a.appliedOn, '2026-06-03');
  assert.deepEqual(a.followUps, []);
  assert.equal(storage.dump('jobtrail.apps').apps[0].company, 'Acme');
  assert.equal(storage.dump('jobtrail.apps').version, SCHEMA_VERSION);
});

test('load survives corrupt or missing data', () => {
  assert.deepEqual(createStore({ storage: memoryStorage({ 'jobtrail.apps': '{nope' }) }).load(), []);
  assert.deepEqual(createStore({ storage: memoryStorage({ 'jobtrail.apps': '{"a":1}' }) }).load(), []);
  assert.deepEqual(createStore({}).load(), []);
});

test('status changes set respondedOn once, and notify subscribers', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const a = s.add({ company: 'A', role: 'R', appliedOn: '2026-05-01' });
  const seen = [];
  s.subscribe((c) => seen.push(c.type));
  s.setStatus(a.id, 'screening');
  assert.equal(a.respondedOn, '2026-06-03');
  a.respondedOn = '2026-05-20';
  s.setStatus(a.id, 'interviewing');
  assert.equal(a.respondedOn, '2026-05-20');
  assert.deepEqual(seen, ['status', 'status']);
});

test('remove + restore puts an application back where it was', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const [x, y, z] = ['x', 'y', 'z'].map((c) => s.add({ company: c, role: 'r' }));
  const gone = s.remove(y.id);
  assert.deepEqual(s.apps.map((a) => a.company), ['x', 'z']);
  s.restore(gone, 1);
  assert.deepEqual(s.apps.map((a) => a.company), ['x', 'y', 'z']);
  assert.equal(s.remove('missing'), null);
  void x, z;
});

test('a failing storage emits an error but keeps working in memory', () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  const s = createStore({ storage, clock });
  const errors = [];
  s.subscribe((c) => c.type === 'error' && errors.push(c.error.message));
  s.add({ company: 'A', role: 'R' });
  assert.equal(s.apps.length, 1);
  assert.deepEqual(errors, ['QuotaExceededError']);
});

test('reload picks up data written elsewhere and notifies', () => {
  const storage = memoryStorage();
  const s = createStore({ storage, clock });
  s.add({ company: 'A', role: 'R' });
  storage.setItem('jobtrail.apps', JSON.stringify({ version: 3, apps: [] }));
  const seen = [];
  s.subscribe((c) => seen.push(c.type));
  s.reload();
  assert.equal(s.apps.length, 0);
  assert.deepEqual(seen, ['external']);
});

test('history records creation, status changes, follow-ups and notes', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const a = s.add({ company: 'A', role: 'R', status: 'saved' });
  s.setStatus(a.id, 'applied');
  s.followUp(a.id);
  s.note(a.id, '  Spoke to Priya at the meetup  ');
  s.note(a.id, '   ');
  s.setStatus(a.id, 'applied'); // no-op, not logged
  assert.deepEqual(a.history, [
    { on: '2026-06-03', type: 'created', to: 'saved' },
    { on: '2026-06-03', type: 'status', from: 'saved', to: 'applied' },
    { on: '2026-06-03', type: 'follow-up' },
    { on: '2026-06-03', type: 'note', text: 'Spoke to Priya at the meetup' },
  ]);
});

test('settings default sensibly, persist, and survive reloads', () => {
  const storage = memoryStorage();
  const s = createStore({ storage, clock });
  assert.equal(s.settings.rules.firstFollowUp, 7);
  s.updateSettings({ rules: { firstFollowUp: 4 }, weeklyGoal: 10 });
  s.add({ company: 'A', role: 'R' });
  const again = createStore({ storage, clock });
  again.load();
  assert.equal(again.settings.rules.firstFollowUp, 4);
  assert.equal(again.settings.rules.nextFollowUp, 7, 'other rules keep defaults');
  assert.equal(again.settings.weeklyGoal, 10);
  assert.equal(again.apps.length, 1);
});

test('snapshot + revert undo a change completely', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const a = s.add({ company: 'A', role: 'R', appliedOn: '2026-05-01' });
  const before = s.snapshot(a.id);
  s.setStatus(a.id, 'interviewing');
  s.revert(before);
  const now = s.find(a.id);
  assert.equal(now.status, 'applied');
  assert.equal(now.respondedOn, undefined);
  assert.equal(now.history.length, 1);
});

test('batch saves and notifies once', () => {
  const storage = memoryStorage();
  const s = createStore({ storage, clock });
  const seen = [];
  s.subscribe((c) => seen.push(c.type));
  s.batch(() => {
    s.add({ company: 'A', role: 'R' });
    s.add({ company: 'B', role: 'R' });
  });
  assert.deepEqual(seen, ['batch']);
  assert.equal(storage.dump('jobtrail.apps').apps.length, 2);
});

test('replacing the next interview keeps the old one in history', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const a = s.add({ company: 'A', role: 'R', status: 'interviewing', nextInterview: '2026-06-01T10:00', interviewNote: 'Recruiter screen' });
  s.update(a.id, { nextInterview: '2026-06-08T15:00', interviewNote: 'Technical' });
  assert.deepEqual(a.history.at(-1), { on: '2026-06-01', type: 'interview', text: 'Recruiter screen' });
  s.update(a.id, { notes: 'unrelated edit', nextInterview: '2026-06-08T15:00' });
  assert.equal(a.history.filter((e) => e.type === 'interview').length, 1, 'unchanged interview is not logged again');
});

test('removeNote deletes notes but never status history', () => {
  const s = createStore({ storage: memoryStorage(), clock });
  const a = s.add({ company: 'A', role: 'R' });
  s.note(a.id, 'typo');
  assert.equal(s.removeNote(a.id, 0), null, 'created entry is not a note');
  assert.equal(s.removeNote(a.id, 1).text, 'typo');
  assert.equal(a.history.length, 1);
});
