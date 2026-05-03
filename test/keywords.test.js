import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractKeywords } from '../src/keywords.js';

const JD = `We're hiring a Senior Backend Engineer. You have 5+ years with Python or Go services,
PostgreSQL and Redis, and you've run things on AWS with Docker and Kubernetes (k8s). Experience with
JavaScript is nice; React Native is not needed. Bachelor's degree or equivalent. We can't sponsor visas.`;

test('finds skills without false friends', () => {
  const k = extractKeywords(JD);
  for (const s of ['Python', 'Go', 'PostgreSQL', 'Redis', 'AWS', 'Docker', 'Kubernetes', 'JavaScript', 'React Native']) assert.ok(k.skills.includes(s), s);
  assert.ok(!k.skills.includes('Java'), 'JavaScript is not Java');
  assert.ok(!k.skills.includes('React'), 'React Native is not React');
});

test('finds years, degree and visa sponsorship', () => {
  const k = extractKeywords(JD);
  assert.equal(k.years, 5);
  assert.equal(k.degree, true);
  assert.equal(k.visa, 'not offered');
  assert.equal(extractKeywords('3-5 years of experience. Visa sponsorship available.').years, 3);
  assert.equal(extractKeywords('Visa sponsorship available.').visa, 'offered');
  assert.deepEqual(extractKeywords(''), { skills: [], years: null, degree: false, visa: null });
});
