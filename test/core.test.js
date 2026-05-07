import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ghostScore } from '../src/ghost.js';
import { nextAction, agenda, stats, daysBetween } from '../src/followup.js';
import { toCsv, fromCsv } from '../src/io.js';

const TODAY = new Date('2026-05-21T10:00:00Z');
const daysAgo = (n) => new Date(TODAY.getTime() - n * 86400000).toISOString().slice(0, 10);
const LONG = 'We are building payments infrastructure for small businesses. '.repeat(15);

test('ghostScore: a fresh, specific posting is low risk', () => {
  const r = ghostScore({ postedDaysAgo: 4, salaryListed: true, hiringManagerNamed: true, description: LONG });
  assert.equal(r.level, 'low');
  assert.equal(r.score, 0);
});

test('ghostScore: old, reposted talent-pool listing is high risk, with reasons', () => {
  const r = ghostScore({
    postedDaysAgo: 75,
    repostCount: 3,
    salaryListed: false,
    description: 'Join our talent community! We are always hiring rockstar ninjas in a fast-paced environment.',
  });
  assert.equal(r.level, 'high');
  assert.equal(r.score, 100);
  assert.ok(r.reasons.some((x) => /talent-pool/.test(x.text)));
  assert.ok(r.reasons.some((x) => /Reposted 3 times/.test(x.text)));
  // reasons are sorted by weight
  for (let i = 1; i < r.reasons.length; i++) assert.ok(r.reasons[i - 1].weight >= r.reasons[i].weight);
});

test('ghostScore: medium band', () => {
  const r = ghostScore({ postedDaysAgo: 40, salaryListed: false, description: LONG });
  assert.equal(r.score, 25);
  assert.equal(r.level, 'medium');
});

test('ghostScore: agency postings and very wide salary ranges', async () => {
  const { salaryRange } = await import('../src/ghost.js');
  assert.deepEqual(salaryRange('£40k–£120k'), [40000, 120000]);
  assert.deepEqual(salaryRange('£60–70k'), [60000, 70000]);
  assert.deepEqual(salaryRange('$120k-150,000'), [120000, 150000]);
  assert.deepEqual(salaryRange('90,000 - 110,000 USD'), [90000, 110000]);
  assert.equal(salaryRange('competitive'), null);
  const wide = ghostScore({ salary: '$50k - $200k', description: LONG }, '2026-05-01');
  assert.equal(wide.score, 10);
  assert.equal(ghostScore({ salary: '$90k - $110k', description: LONG }, '2026-05-01').score, 0);
  const agency = ghostScore({ description: LONG + ' We are recruiting on behalf of our client, a leading company in the fintech space.' }, '2026-05-01');
  assert.ok(agency.reasons.some((r) => /unnamed client/.test(r.text)));
});

test('nextAction: nothing to do in the first week after applying', () => {
  assert.equal(nextAction({ status: 'applied', appliedOn: daysAgo(3) }, TODAY), null);
});

test('nextAction: first, second and final follow-up escalation', () => {
  const app = { company: 'Acme', role: 'Backend Engineer', status: 'applied', appliedOn: daysAgo(8), contactName: 'Priya Shah' };
  const first = nextAction(app, TODAY);
  assert.equal(first.kind, 'follow-up');
  assert.match(first.template.body, /^Hi Priya,/);
  assert.match(first.template.subject, /Backend Engineer/);

  app.followUps = [daysAgo(2)];
  assert.equal(nextAction(app, TODAY), null, 'just followed up');
  app.followUps = [daysAgo(9)];
  assert.match(nextAction(app, TODAY).template.body, /filled or put on hold/);

  app.appliedOn = daysAgo(40);
  app.followUps = [daysAgo(30), daysAgo(15)];
  assert.equal(nextAction(app, TODAY).kind, 'close');
});

test('nextAction: interview follow-ups are more urgent', () => {
  const a = nextAction({ role: 'PM', status: 'interviewing', appliedOn: daysAgo(20), lastContactOn: daysAgo(6) }, TODAY);
  assert.equal(a.urgency, 3);
  assert.match(a.template.subject, /interview/);
});

test('nextAction: closed applications need nothing', () => {
  for (const status of ['offer', 'rejected', 'ghosted', 'withdrawn']) {
    assert.equal(nextAction({ status, appliedOn: daysAgo(90) }, TODAY), null);
  }
});

test('nextAction: interview prep reminders and no nagging before it', () => {
  const at = (n, time = '') => daysAgo(-n) + time;
  const base = { role: 'Dev', status: 'interviewing', appliedOn: daysAgo(20), lastContactOn: daysAgo(10) };
  assert.match(nextAction({ ...base, nextInterview: at(0, 'T14:30'), interviewNote: 'Panel' }, TODAY).text, /^Interview today at 14:30 \(Panel\)/);
  assert.match(nextAction({ ...base, nextInterview: at(1) }, TODAY).text, /^Interview tomorrow\./);
  assert.equal(nextAction({ ...base, nextInterview: at(3) }, TODAY).urgency, 2);
  assert.equal(nextAction({ ...base, nextInterview: at(6) }, TODAY), null, 'quiet days before an interview are fine');
  // two days after the interview: too soon to chase; six days after: ask about next steps
  assert.equal(nextAction({ ...base, nextInterview: at(-2) }, TODAY), null);
  assert.equal(nextAction({ ...base, nextInterview: at(-6) }, TODAY).kind, 'follow-up');
});

test('nextAction: follow-ups from the applied stage do not mute interview reminders', () => {
  const a = nextAction({ role: 'Dev', status: 'interviewing', appliedOn: daysAgo(30), followUps: [daysAgo(22)], respondedOn: daysAgo(15), lastContactOn: daysAgo(5) }, TODAY);
  assert.equal(a.urgency, 3);
  assert.match(a.text, /Ask about next steps/);
});

test('nextAction: offer deadlines and apply-by dates', () => {
  const soon = (n) => daysAgo(-n);
  assert.match(nextAction({ status: 'offer', offerDeadline: soon(1) }, TODAY).text, /^Offer deadline tomorrow/);
  assert.equal(nextAction({ status: 'offer', offerDeadline: soon(1) }, TODAY).urgency, 3);
  assert.equal(nextAction({ status: 'offer', offerDeadline: soon(6) }, TODAY).urgency, 1);
  assert.equal(nextAction({ status: 'offer', offerDeadline: soon(20) }, TODAY), null);
  assert.equal(nextAction({ status: 'offer' }, TODAY), null);
  assert.match(nextAction({ status: 'saved', savedOn: daysAgo(1), applyBy: soon(0) }, TODAY).text, /close today/);
  assert.match(nextAction({ status: 'saved', savedOn: daysAgo(1), applyBy: soon(-2) }, TODAY).text, /passed 2 days ago/);
  assert.equal(nextAction({ status: 'saved', savedOn: daysAgo(1), applyBy: soon(10) }, TODAY), null);
});

test('agenda hides snoozed items until the snooze ends', () => {
  const app = { id: 1, status: 'applied', appliedOn: daysAgo(10) };
  assert.equal(agenda([{ ...app, snoozedUntil: daysAgo(-2) }], TODAY).length, 0);
  assert.equal(agenda([{ ...app, snoozedUntil: daysAgo(0) }], TODAY).length, 1);
});

test('follow-up thresholds are configurable', () => {
  const app = { status: 'applied', appliedOn: daysAgo(4) };
  assert.equal(nextAction(app, TODAY), null);
  assert.equal(nextAction(app, TODAY, { firstFollowUp: 3 }).kind, 'follow-up');
  const nudged = { status: 'applied', appliedOn: daysAgo(40), followUps: [daysAgo(30), daysAgo(20)] };
  assert.equal(nextAction(nudged, TODAY).kind, 'close');
  const three = nextAction(nudged, TODAY, { maxFollowUps: 3 });
  assert.equal(three.kind, 'follow-up');
  assert.match(three.text, /One last nudge/);
});

test('agenda sorts by urgency', () => {
  const list = agenda(
    [
      { id: 1, status: 'applied', appliedOn: daysAgo(10) },
      { id: 2, status: 'interviewing', appliedOn: daysAgo(20), lastContactOn: daysAgo(6) },
      { id: 3, status: 'saved', savedOn: daysAgo(9) },
      { id: 4, status: 'applied', appliedOn: daysAgo(1) },
    ],
    TODAY,
  );
  assert.deepEqual(list.map((x) => x.app.id), [2, 1, 3]);
});

test('stats: response rate, median time and by-source breakdown', () => {
  const s = stats(
    [
      { source: 'LinkedIn', status: 'rejected', appliedOn: daysAgo(30), respondedOn: daysAgo(20) },
      { source: 'LinkedIn', status: 'ghosted', appliedOn: daysAgo(30) },
      { source: 'LinkedIn', status: 'applied', appliedOn: daysAgo(2) },
      { source: 'Referral', status: 'interviewing', appliedOn: daysAgo(14), respondedOn: daysAgo(10) },
      { status: 'saved' },
    ],
    TODAY,
  );
  assert.equal(s.sent, 4);
  assert.equal(s.thisWeek, 1);
  assert.equal(s.responseRate, 0.5);
  assert.equal(s.interviewRate, 0.25);
  assert.equal(s.ghostRate, 0.25);
  assert.equal(s.medianDaysToResponse, 7);
  assert.deepEqual(s.bySource.referral, { sent: 1, responded: 1, interviews: 1 });
  assert.deepEqual(s.bySource.linkedin, { sent: 3, responded: 1 });
  assert.equal(s.sourceLabels.linkedin, 'LinkedIn');
  assert.deepEqual(s.funnel, { sent: 4, responded: 2, interviews: 1, offers: 0 });
});

test('stats: an interview followed by a rejection still counts as an interview', () => {
  const s = stats([
    { status: 'rejected', appliedOn: daysAgo(30), respondedOn: daysAgo(25), history: [{ on: daysAgo(20), type: 'status', from: 'screening', to: 'interviewing' }, { on: daysAgo(10), type: 'status', from: 'interviewing', to: 'rejected' }] },
    { status: 'rejected', appliedOn: daysAgo(30), respondedOn: daysAgo(25) },
  ], TODAY);
  assert.equal(s.interviewRate, 0.5);
});

test('daysBetween ignores time of day', () => {
  assert.equal(daysBetween('2026-05-01T23:59:00Z', '2026-05-02T00:01:00Z'), 1);
});

test('CSV round trip keeps data, including commas and quotes', () => {
  const apps = [
    { id: 'a', company: 'Acme, Inc.', role: 'Dev "II"', status: 'applied', appliedOn: '2026-05-01', followUps: ['2026-05-09'], notes: 'line1\nline2' },
  ];
  let n = 0;
  const back = fromCsv(toCsv(apps), () => `id${n++}`);
  assert.equal(back.length, 1);
  assert.equal(back[0].company, 'Acme, Inc.');
  assert.equal(back[0].role, 'Dev "II"');
  assert.equal(back[0].notes, 'line1\nline2');
  assert.deepEqual(back[0].followUps, ['2026-05-09']);
});

test('fromCsv accepts a hand-made spreadsheet', () => {
  const apps = fromCsv('Company,Job Title,Date Applied,Link\nGlobex,Data Analyst,2026-04-02,https://x.test/1\nInitech,QA,,\n');
  assert.equal(apps[0].role, 'Data Analyst');
  assert.equal(apps[0].status, 'applied');
  assert.equal(apps[1].status, 'saved');
  assert.throws(() => fromCsv('Name,Date\nx,y\n'), /Company/);
});

test('normalizeStatus maps common words from spreadsheets and other trackers', async () => {
  const { normalizeStatus } = await import('../src/io.js');
  const cases = {
    Interview: 'interviewing', 'Phone Screen': 'screening', 'On-site': 'interviewing', Wishlist: 'saved',
    Rejected: 'rejected', 'No response': 'ghosted', Withdrew: 'withdrawn', 'Offer received': 'offer',
    APPLIED: 'applied', 'take_home': 'screening',
  };
  for (const [raw, want] of Object.entries(cases)) assert.equal(normalizeStatus(raw), want, raw);
  assert.equal(normalizeStatus('banana'), null);
  assert.equal(normalizeStatus(''), null);
});

test('fromCsv never produces an unknown status', () => {
  const apps = fromCsv('Company,Role,Status,Date Applied\nA,Dev,Interview,2026-04-01\nB,Dev,???,2026-04-01\nC,Dev,???,\n');
  assert.deepEqual(apps.map((a) => a.status), ['interviewing', 'applied', 'saved']);
});

test('ghostScore ages a posting from its postedOn date', () => {
  const job = { postedOn: '2026-04-01', salaryListed: true, description: LONG };
  assert.equal(ghostScore(job, '2026-04-20').score, 0);
  assert.equal(ghostScore(job, '2026-05-10').score, 15);
  assert.equal(ghostScore(job, '2026-06-10').score, 30);
});

test('JSON backup round trip keeps everything, including ghost data', async () => {
  const { toBackup, fromBackup, mergeById } = await import('../src/io.js');
  const apps = [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: '2026-05-01', followUps: ['2026-05-09'], ghost: { postedOn: '2026-04-01', repostCount: 2 }, savedOn: '2026-05-01' }];
  const back = fromBackup(toBackup(apps));
  assert.deepEqual(back, apps);
  assert.throws(() => fromBackup('{"hello":1}'), /jobtrail backup/);
  assert.throws(() => fromBackup('nope'), /valid JSON/);
  const merged = mergeById([{ id: 'a', company: 'Old' }, { id: 'b', company: 'B' }], back);
  assert.equal(merged.added, 0);
  assert.equal(merged.updated, 1);
  assert.deepEqual(merged.apps.map((x) => x.company), ['Acme', 'B']);
});

test('isoDate keeps the calendar day in every time zone', async () => {
  const { isoDate } = await import('../src/io.js');
  assert.equal(isoDate('May 1, 2026'), '2026-05-01');
  assert.equal(isoDate('1 May 2026'), '2026-05-01');
  assert.equal(isoDate('2026-05-01'), '2026-05-01');
  assert.equal(isoDate('03/05/2026'), '2026-05-03', 'day first');
  assert.equal(isoDate('5/13/2026'), '2026-05-13', 'month first when day > 12');
  assert.equal(isoDate('31/02/2026'), '', 'impossible date');
  assert.equal(isoDate('soon'), '');
});

test('CSV import reads location, work mode and contact email', () => {
  const apps = fromCsv('Company,Role,Location,Remote,Email\nAcme,Dev,Berlin,Hybrid,hr@acme.test\nB,QA,Pune,yes,\nC,PM,NYC,On-site,\n');
  assert.deepEqual(apps.map((a) => [a.location, a.workMode]), [['Berlin', 'hybrid'], ['Pune', 'remote'], ['NYC', 'onsite']]);
  assert.equal(apps[0].contactEmail, 'hr@acme.test');
  const back = fromCsv(toCsv(apps));
  assert.equal(back[0].workMode, 'hybrid');
  assert.equal(back[0].contactEmail, 'hr@acme.test');
});

test('outcomes groups closed applications by how far they got', async () => {
  const { outcomes } = await import('../src/followup.js');
  const o = outcomes([
    { status: 'ghosted', appliedOn: daysAgo(30) },
    { status: 'rejected', appliedOn: daysAgo(30), respondedOn: daysAgo(20) },
    { status: 'rejected', appliedOn: daysAgo(30), respondedOn: daysAgo(20), history: [{ to: 'interviewing' }] },
    { status: 'applied', appliedOn: daysAgo(3) },
    { status: 'withdrawn' },
  ]);
  assert.deepEqual(o, { 'No reply': 1, 'After a reply': 1, 'After interviewing': 1 });
});

test('fromCsv reads Huntr/Teal-style exports', () => {
  const huntr = fromCsv('Job Title,Company Name,List,Job URL,Date Applied,Date Saved\nSWE,Acme,Interview,https://x.test/1,2026-04-05,2026-04-01\nPM,Globex,Wishlist,,,2026-04-03\n');
  assert.deepEqual(huntr.map((a) => [a.company, a.role, a.status]), [['Acme', 'SWE', 'interviewing'], ['Globex', 'PM', 'saved']]);
  assert.equal(huntr[0].url, 'https://x.test/1');
  assert.equal(huntr[1].savedOn, '2026-04-03');
});

test('CSV round trip keeps dates, interviews and deadlines; ghost score is an extra column', () => {
  const apps = [{ id: 'a', company: 'Acme', role: 'Dev', status: 'interviewing', savedOn: '2026-05-01', appliedOn: '2026-05-02', nextInterview: '2026-06-10T14:30', interviewNote: 'Panel', applyBy: '', offerDeadline: '', followUps: [] }];
  const csv = toCsv(apps, { scoreOf: () => 42 });
  assert.match(csv.split('\n')[0], /,ghostRisk$/);
  assert.match(csv.split('\n')[1], /,42$/);
  const [b] = fromCsv(csv);
  assert.equal(b.nextInterview, '2026-06-10T14:30');
  assert.equal(b.interviewNote, 'Panel');
  assert.equal(b.savedOn, '2026-05-01');
});

test('CSV export neutralises spreadsheet formulas and import restores the text', async () => {
  const { defuse } = await import('../src/io.js');
  assert.equal(defuse('=HYPERLINK("http://evil","x")'), `'=HYPERLINK("http://evil","x")`);
  assert.equal(defuse('-1+2'), "'-1+2");
  assert.equal(defuse('Acme'), 'Acme');
  const csv = toCsv([{ company: '=cmd|calc', role: '@SUM(A1)', notes: '+44 20 7946 0000', status: 'applied', followUps: [] }]);
  const line = csv.split('\n')[1];
  assert.match(line, /^'=cmd\|calc,'@SUM\(A1\)/);
  const [back] = fromCsv(csv);
  assert.equal(back.company, '=cmd|calc');
  assert.equal(back.notes, '+44 20 7946 0000');
});

test('ghostScore does not penalise a missing salary when one was entered', () => {
  assert.equal(ghostScore({ salaryListed: false, description: LONG }, '2026-05-01').score, 10);
  assert.equal(ghostScore({ salaryListed: false, salary: '£60–70k', description: LONG }, '2026-05-01').score, 0);
});

test('nextUp finds the first future reminder', async () => {
  const { nextUp } = await import('../src/followup.js');
  const n = nextUp([{ id: 1, role: 'Dev', company: 'Acme', status: 'applied', appliedOn: daysAgo(4) }], TODAY);
  assert.equal(n.inDays, 3);
  assert.equal(n.app.company, 'Acme');
  assert.equal(nextUp([{ status: 'rejected', appliedOn: daysAgo(4) }], TODAY), null);
});

test('agenda breaks ties by longest wait', () => {
  const list = agenda(
    [
      { id: 'recent', status: 'applied', appliedOn: daysAgo(8) },
      { id: 'oldest', status: 'applied', appliedOn: daysAgo(20) },
      { id: 'mid', status: 'applied', appliedOn: daysAgo(12) },
    ],
    TODAY,
  );
  assert.deepEqual(list.map((x) => x.app.id), ['oldest', 'mid', 'recent']);
});
