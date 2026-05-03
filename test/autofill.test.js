import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromJobUrl } from '../src/autofill.js';

test('ATS links give the company', () => {
  assert.equal(fromJobUrl('https://boards.greenhouse.io/acme-corp/jobs/123').company, 'Acme Corp');
  assert.equal(fromJobUrl('https://job-boards.greenhouse.io/stripe/jobs/1').company, 'Stripe');
  assert.equal(fromJobUrl('https://boards.greenhouse.io/embed/job_app?for=figma&token=1').company, 'Figma');
  assert.equal(fromJobUrl('jobs.lever.co/netflix/abc-123').company, 'Netflix');
  assert.equal(fromJobUrl('https://jobs.ashbyhq.com/linear/xyz').company, 'Linear');
  assert.equal(fromJobUrl('https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/1').company, 'Nvidia');
  assert.equal(fromJobUrl('https://apply.workable.com/huggingface/j/1/').company, 'Huggingface');
  assert.equal(fromJobUrl('https://jobs.lever.co/netflix/abc').source, 'Company site');
});

test('job boards give the source only', () => {
  assert.deepEqual(fromJobUrl('https://www.linkedin.com/jobs/view/123'), { source: 'LinkedIn' });
  assert.deepEqual(fromJobUrl('https://in.indeed.com/viewjob?jk=1'), { source: 'Indeed' });
  assert.deepEqual(fromJobUrl('https://wellfound.com/jobs/1'), { source: 'Wellfound' });
});

test('company career sites give the company', () => {
  assert.deepEqual(fromJobUrl('https://careers.spotify.com/job/1'), { company: 'Spotify', source: 'Company site' });
  assert.deepEqual(fromJobUrl('https://acme.com/careers/backend'), { company: 'Acme', source: 'Company site' });
  assert.deepEqual(fromJobUrl('https://example.com/blog'), {});
  assert.deepEqual(fromJobUrl('not a url at all'), {});
});
