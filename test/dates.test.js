import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { todayISO, daysBetween, addDays, isISODate } from '../src/dates.js';

const originalTZ = process.env.TZ;
after(() => {
  if (originalTZ === undefined) delete process.env.TZ;
  else process.env.TZ = originalTZ;
});

test('todayISO uses the local calendar day, not UTC', () => {
  process.env.TZ = 'Asia/Kolkata';
  // 20:00 UTC on 1 June is 01:30 on 2 June in India
  assert.equal(todayISO(new Date('2026-06-01T20:00:00Z')), '2026-06-02');
  process.env.TZ = 'America/Los_Angeles';
  // 03:00 UTC on 2 June is still 1 June in California
  assert.equal(todayISO(new Date('2026-06-02T03:00:00Z')), '2026-06-01');
});

test('daysBetween counts calendar days for strings and local Dates', () => {
  process.env.TZ = 'Asia/Kolkata';
  assert.equal(daysBetween('2026-05-30', '2026-06-02'), 3);
  assert.equal(daysBetween('2026-06-01', new Date('2026-06-01T20:00:00Z')), 1);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2, 'unaffected by DST changes');
});

test('addDays and isISODate', () => {
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.ok(isISODate('2026-06-01'));
  assert.ok(!isISODate('01/06/2026'));
  assert.ok(!isISODate('2026-13-45'));
});
