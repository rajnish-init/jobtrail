import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, daysAgo } from './helpers/dom.js';

test('demo mode loads sample data, stats and the today list', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  assert.equal(ui.$$('.stat').length, 6);
  const agenda = ui.text('#agenda');
  assert.match(agenda, /Northwind.*Interview tomorrow at 15:00 \(System design with Priya\)/);
  assert.match(agenda, /Initech.*Mark it as ghosted/);
  assert.equal(ui.$$('#apps tr').length, 4, 'open filter hides the rejected one');
});

test('adding an application through the editor saves it', async () => {
  const ui = await boot();
  ui.click('#add');
  assert.ok(ui.$('#editor').open || ui.$('#editor').hasAttribute('open'));
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Data Engineer');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  const apps = ui.stored();
  assert.equal(apps.length, 1);
  assert.equal(apps[0].company, 'Acme');
  assert.equal(apps[0].status, 'applied');
  assert.match(ui.text('#apps'), /Data Engineer/);
});

test('ghost check preview updates live from the editor fields', async () => {
  const ui = await boot();
  ui.click('#add');
  ui.setValue('#form [name=postedDaysAgo]', '65');
  ui.setValue('#form [name=description]', 'Join our talent community for future opportunities.');
  assert.match(ui.text('#ghost-live'), /^high risk/);
  assert.ok(ui.$$('#ghost-reasons li').length >= 2);
});

test('following up removes the item from today and records the date', async () => {
  const ui = await boot({
    storage: { 'jobtrail.apps': [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), followUps: [] }] },
  });
  ui.click('[data-followed="g"]');
  assert.doesNotMatch(ui.dueText(), /Globex/);
  assert.equal(ui.stored()[0].followUps.length, 1);
});

test('changing status in the table records a response date', async () => {
  const ui = await boot({
    storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] },
  });
  ui.setValue('[data-row-status="a"]', 'screening', 'change');
  const [a] = ui.stored();
  assert.equal(a.status, 'screening');
  assert.ok(a.respondedOn);
});

test('CSV export downloads every application', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#export');
  const csv = await ui.lastDownload();
  assert.equal(csv.trim().split('\n').length, 6);
});

test('user text is escaped when rendered', async () => {
  const ui = await boot({
    storage: { 'jobtrail.apps': [{ id: 'x', company: '<img src=x onerror=alert(1)>', role: 'Dev', status: 'applied', appliedOn: daysAgo(1), followUps: [] }] },
  });
  assert.equal(ui.$$('#apps img').length, 0);
  assert.match(ui.$('#apps').innerHTML, /&lt;img/);
});

test('javascript: links from imported data are not rendered as links', async () => {
  const ui = await boot({
    storage: { 'jobtrail.apps': [
      { id: 'x', company: 'Evil', role: 'Bad link', url: 'javascript:alert(document.cookie)', status: 'applied', appliedOn: daysAgo(1), followUps: [] },
      { id: 'y', company: 'Good', role: 'Good link', url: 'boards.greenhouse.io/good/jobs/1', status: 'applied', appliedOn: daysAgo(1), followUps: [] },
    ] },
  });
  const links = ui.$$('#apps a');
  assert.equal(links.length, 1);
  assert.equal(links[0].getAttribute('href'), 'https://boards.greenhouse.io/good/jobs/1');
});

test('editor round-trips "posted N days ago" through a stored date', async () => {
  const ui = await boot();
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Dev');
  ui.setValue('#form [name=postedDaysAgo]', '20');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.equal(ui.stored()[0].ghost.postedOn, daysAgo(20));
  ui.click(ui.$('[data-edit]'));
  assert.equal(ui.$('#form [name=postedDaysAgo]').value, '20');
});

test('backup downloads JSON that can be restored', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#backup');
  const json = JSON.parse(await ui.lastDownload());
  assert.equal(json.app, 'jobtrail');
  assert.equal(json.apps.length, 5);
  assert.ok(json.apps.some((a) => a.ghost?.description));
});

test('importing the same CSV twice does not duplicate applications', async () => {
  const ui = await boot();
  const csv = 'Company,Role,Status,Date Applied\nAcme,Dev,Interview,2026-05-01\nGlobex,QA,Applied,2026-05-02\nacme,DEV,Applied,2026-05-01\n';
  await ui.chooseFile('#import', 'jobs.csv', csv);
  assert.equal(ui.stored().length, 2);
  assert.match(ui.toasts().at(-1), /Imported 2 applications \(skipped 1/);
  await ui.chooseFile('#import', 'jobs.csv', csv);
  assert.equal(ui.stored().length, 2);
  assert.match(ui.toasts().at(-1), /Imported 0 applications \(skipped 3/);
});

test('restoring a backup merges by id', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Old', role: 'Dev', status: 'applied', followUps: [] }] } });
  const backup = JSON.stringify({ app: 'jobtrail', version: 3, apps: [{ id: 'a', company: 'New', role: 'Dev', status: 'offer', followUps: [] }, { id: 'b', company: 'B', role: 'QA', status: 'saved', followUps: [] }] });
  await ui.chooseFile('#import', 'backup.json', backup);
  assert.deepEqual(ui.stored().map((a) => a.company), ['New', 'B']);
  assert.match(ui.toasts().at(-1), /Restored 1 application, updated 1/);
});

test('a bad import file shows an error toast instead of an alert', async () => {
  const ui = await boot();
  await ui.chooseFile('#import', 'x.csv', 'Name,Date\nx,y\n');
  assert.match(ui.toasts().at(-1), /Company/);
  assert.ok(ui.$('#toasts .toast.error'));
  assert.equal(ui.alerts.length, 0);
  assert.equal(ui.$('#toasts').getAttribute('aria-live'), 'polite');
});

test('delete is immediate and can be undone from the toast', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const before = ui.stored().map((a) => a.company);
  const row = ui.$$('#apps tr').find((r) => r.textContent.includes('Globex'));
  ui.click(row.querySelector('[data-del]'));
  assert.ok(!ui.stored().some((a) => a.company === 'Globex'));
  assert.match(ui.toasts().at(-1), /Deleted Platform Engineer at Globex/);
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  assert.deepEqual(ui.stored().map((a) => a.company), before);
});

test('storage failures are reported once with a backup action', async () => {
  const ui = await boot();
  ui.window.Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Dev');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Globex');
  ui.setValue('#form [name=role]', 'QA');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  const errs = ui.$$('#toasts .toast.error');
  assert.equal(errs.length, 1);
  assert.match(errs[0].textContent, /Couldn't save/);
  assert.match(ui.text('#apps'), /Globex/, 'keeps working in memory');
});

test('changes made in another tab show up without a reload', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(1), followUps: [] }] } });
  const other = { version: 3, apps: [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(1), followUps: [] }, { id: 'b', company: 'Globex', role: 'QA', status: 'applied', appliedOn: daysAgo(1), followUps: [] }] };
  ui.window.localStorage.setItem('jobtrail.apps', JSON.stringify(other));
  ui.window.dispatchEvent(new ui.window.StorageEvent('storage', { key: 'jobtrail.apps' }));
  assert.match(ui.text('#apps'), /Globex/);
  // and a later edit here keeps the other tab's addition
  ui.setValue('[data-row-status="a"]', 'screening', 'change');
  assert.deepEqual(ui.stored().map((a) => a.company), ['Acme', 'Globex']);
});

test('editor shows the activity timeline and adds notes with Enter', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] } });
  ui.click('#add');
  assert.ok(ui.$('#activity').hidden, 'no timeline for a new application');
  ui.click('[data-edit="a"]');
  assert.ok(!ui.$('#activity').hidden);
  ui.setValue('#note-input', 'Referred by Sam');
  ui.$('#note-input').dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.match(ui.text('#timeline li'), /Referred by Sam/);
  assert.equal(ui.stored()[0].history.at(-1).text, 'Referred by Sam');
  assert.ok(ui.$('#editor').open || ui.$('#editor').hasAttribute('open'), 'Enter did not submit/close the editor');
});

test('search filters the table as you type', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.setValue('#search', 'globex');
  assert.equal(ui.$$('#apps tr').length, 1);
  assert.match(ui.text('#apps'), /Globex/);
  ui.setValue('#search', 'zzz');
  assert.match(ui.text('#apps'), /No open applications matching “zzz”/);
});

test('filter menu shows counts and can pick a single status', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const labels = ui.$$('#filter option').map((o) => o.textContent);
  assert.ok(labels.includes('Open (4)'));
  assert.ok(labels.includes('All (5)'));
  assert.ok(labels.includes('Rejected (1)'));
  ui.setValue('#filter', 'rejected', 'change');
  assert.equal(ui.$$('#apps tr').length, 1);
  assert.match(ui.text('#apps'), /Umbrella/);
  assert.equal(ui.$('#filter').value, 'rejected', 'selection survives re-render');
});

test('clicking a column header sorts and updates aria-sort', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const roles = () => ui.$$('#apps tr td:nth-child(2)').map((td) => td.firstChild.textContent.trim());
  ui.click('th[data-sort="ghost"] button');
  assert.equal(roles()[0], 'Software Engineer II');
  assert.equal(ui.$('th[data-sort="ghost"]').getAttribute('aria-sort'), 'descending');
  assert.equal(ui.$('th[data-sort="applied"]').getAttribute('aria-sort'), null);
  ui.click('th[data-sort="role"] button');
  assert.deepEqual(roles(), [...roles()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
  ui.click('th[data-sort="role"] button');
  assert.equal(ui.$('th[data-sort="role"]').getAttribute('aria-sort'), 'descending');
});

test('editor saves location, work mode, salary and contact email', async () => {
  const ui = await boot();
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Dev');
  ui.setValue('#form [name=location]', 'Lisbon');
  ui.setValue('#form [name=workMode]', 'remote', 'change');
  ui.setValue('#form [name=salary]', '€70k');
  ui.setValue('#form [name=contactEmail]', 'ana@acme.test');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  const [a] = ui.stored();
  assert.deepEqual([a.location, a.workMode, a.salary, a.contactEmail], ['Lisbon', 'remote', '€70k', 'ana@acme.test']);
  assert.match(ui.text('#apps .co'), /Acme · Lisbon · Remote/);
});

test('follow-up items link to a prefilled email to the contact', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), contactName: 'Ana Ruiz', contactEmail: 'ana@globex.test', followUps: [] }] } });
  const a = ui.$$('#agenda a').find((x) => x.textContent.includes('Email'));
  assert.equal(a.textContent, 'Email Ana Ruiz');
  assert.match(a.getAttribute('href'), /^mailto:ana@globex\.test\?subject=SRE%20application/);
  assert.match(decodeURIComponent(a.getAttribute('href')), /Hi Ana,/);
});

test('calendar button appears for upcoming interviews and downloads an .ics', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  assert.ok(!ui.$('#ics').hidden);
  assert.equal(ui.$('#ics').textContent, 'Add interview to calendar');
  ui.click('#ics');
  const ics = await ui.lastDownload();
  assert.match(ics, /SUMMARY:Interview: Backend Engineer at Northwind/);
  const empty = await boot();
  assert.ok(empty.$('#ics').hidden);
});

test('editor shows date fields that fit the status', async () => {
  const ui = await boot();
  ui.click('#add');
  const visible = () => ui.$$('#form [data-for]').filter((l) => !l.hidden).map((l) => l.querySelector('input').name);
  assert.deepEqual(visible(), ['appliedOn', 'lastContactOn']);
  ui.setValue('#form [name=status]', 'saved', 'change');
  assert.deepEqual(visible(), ['applyBy']);
  ui.setValue('#form [name=status]', 'interviewing', 'change');
  assert.deepEqual(visible(), ['appliedOn', 'lastContactOn', 'nextInterview', 'interviewNote']);
  ui.setValue('#form [name=status]', 'offer', 'change');
  assert.deepEqual(visible(), ['appliedOn', 'offerDeadline']);
});

test('snoozing hides an item from today and can be undone', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), followUps: [] }] } });
  ui.click('[data-snooze="g"]');
  assert.doesNotMatch(ui.dueText(), /Globex/);
  assert.equal(ui.stored()[0].snoozedUntil, daysAgo(-3));
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  assert.match(ui.text('#agenda'), /Globex/);
  assert.equal(ui.stored()[0].snoozedUntil, undefined);
});

test('settings change when follow-ups are suggested', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(4), followUps: [] }] } });
  assert.doesNotMatch(ui.dueText(), /Acme/);
  ui.click('#open-settings');
  assert.equal(ui.$('#settings-form [name=firstFollowUp]').value, '7');
  ui.setValue('#settings-form [name=firstFollowUp]', '3');
  ui.$('#settings-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.match(ui.text('#agenda'), /Acme.*No reply 4 days/);
  assert.equal(JSON.parse(ui.window.localStorage.getItem('jobtrail.apps')).settings.rules.firstFollowUp, 3);
});

test('backups carry settings and restoring applies them', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': { version: 3, apps: [], settings: { rules: { firstFollowUp: 4 }, weeklyGoal: 12 } } } });
  ui.click('#backup');
  const text = await ui.lastDownload();
  assert.equal(JSON.parse(text).settings.weeklyGoal, 12);
  const fresh = await boot();
  await fresh.chooseFile('#import', 'b.json', text);
  const saved = JSON.parse(fresh.window.localStorage.getItem('jobtrail.apps'));
  assert.equal(saved.settings.rules.firstFollowUp, 4);
  assert.equal(saved.settings.weeklyGoal, 12);
});

test('weekly goal shows progress in the stats', async () => {
  const apps = [0, 1, 2].map((i) => ({ id: `a${i}`, company: `C${i}`, role: 'Dev', status: 'applied', appliedOn: daysAgo(i * 3), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': { version: 3, apps, settings: { weeklyGoal: 5 } } } });
  const tile = ui.$$('.stat')[1];
  assert.match(tile.textContent, /^3\/5weekly goal/);
  assert.equal(tile.querySelector('progress').getAttribute('value'), '3');
  const none = await boot({ storage: { 'jobtrail.apps': apps } });
  assert.match(none.$$('.stat')[1].textContent, /^3in the last 7 days/);
  assert.equal(none.$$('.stat progress').length, 0);
});

test('board view shows a column per stage and moves cards on status change', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#view-board');
  assert.ok(ui.$('#table-view').hidden);
  assert.equal(ui.$('#view-board').getAttribute('aria-pressed'), 'true');
  const col = (k) => ui.$(`[data-col="${k}"]`);
  assert.match(col('applied').textContent, /Globex/);
  assert.match(col('closed').textContent, /Umbrella/);
  const sel = col('applied').querySelector('[data-row-status]');
  const id = sel.dataset.rowStatus;
  ui.setValue(sel, 'screening', 'change');
  assert.ok(col('screening').querySelector(`[data-id="${id}"]`));
  ui.setValue('#search', 'hooli');
  assert.equal(ui.$$('.job-card').length, 1);
});

test('dragging a card to another column changes its status, with undo', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#view-board');
  const cardEl = ui.$$('.job-card').find((c) => c.textContent.includes('Globex'));
  const id = cardEl.dataset.id;
  const fire = (el, type) => el.dispatchEvent(new ui.window.Event(type, { bubbles: true, cancelable: true }));
  fire(cardEl, 'dragstart');
  const target = ui.$('[data-col="interviewing"]');
  fire(target, 'dragover');
  assert.ok(target.classList.contains('drop-target'));
  fire(target, 'drop');
  assert.equal(ui.stored().find((a) => a.id === id).status, 'interviewing');
  assert.ok(ui.$('[data-col="interviewing"]').querySelector(`[data-id="${id}"]`));
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  const back = ui.stored().find((a) => a.id === id);
  assert.equal(back.status, 'applied');
  assert.equal(back.respondedOn, undefined, 'undo also removes the response date the move added');
  assert.equal(back.history, undefined, 'and the history entry');
});

test('view, filter and sort preferences are remembered', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.setValue('#filter', 'all', 'change');
  ui.click('th[data-sort="ghost"] button');
  ui.click('#view-board');
  const prefs = ui.window.localStorage.getItem('jobtrail.prefs');
  const again = await boot({ storage: { 'jobtrail.prefs': prefs, 'jobtrail.apps': ui.window.localStorage.getItem('jobtrail.apps') } });
  assert.ok(!again.$('#board').hidden);
  assert.equal(again.$('#filter').value, 'all');
  again.click('#view-table');
  assert.equal(again.$('th[data-sort="ghost"]').getAttribute('aria-sort'), 'descending');
  const stale = await boot({ storage: { 'jobtrail.prefs': '{"filter":"nonsense"}' } });
  assert.equal(stale.$('#filter').value, 'open');
});

test('insights show the funnel and per-source rates', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const cells = (r) => [...r.cells].map((c) => ui.text(c)).join(' ');
  const funnel = ui.$$('#funnel tr').map(cells);
  assert.equal(funnel[0], 'Applied 4 100%');
  assert.match(funnel[2], /^Interviewed 1 25%/);
  const sources = ui.$$('#sources tr').map(cells);
  assert.deepEqual(sources[0], 'LinkedIn 2 0% 0%');
  assert.ok(sources.includes('Referral 1 100% 100%'));
});

test('pasting a job link fills empty company and source fields', async () => {
  const ui = await boot();
  ui.click('#add');
  ui.setValue('#form [name=url]', 'https://jobs.lever.co/acme-labs/123', 'change');
  assert.equal(ui.$('#form [name=company]').value, 'Acme Labs');
  assert.equal(ui.$('#form [name=source]').value, 'Company site');
  ui.setValue('#form [name=company]', 'Typed by me');
  ui.setValue('#form [name=url]', 'https://jobs.lever.co/other/1', 'change');
  assert.equal(ui.$('#form [name=company]').value, 'Typed by me', 'never overwrites what you typed');
});

test('editor lists skills and requirements found in the description', async () => {
  const ui = await boot();
  ui.click('#add');
  ui.setValue('#form [name=description]', 'Need 3+ years of TypeScript and AWS. We will sponsor visas: visa sponsorship available.');
  const chips = ui.$$('#keywords .chip').map((c) => c.textContent);
  assert.deepEqual(chips, ['TypeScript', 'AWS']);
  assert.match(ui.text('#keywords'), /asks for 3\+ years · visa sponsorship offered/);
});

test('adding a duplicate warns first and saves on the second try', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme Inc', role: 'Data Engineer', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] } });
  const submit = () => ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  ui.click('#add');
  ui.setValue('#form [name=company]', 'acme inc.');
  ui.setValue('#form [name=role]', 'Data  engineer');
  submit();
  assert.equal(ui.stored().length, 1);
  assert.ok(!ui.$('#dup-warning').hidden);
  assert.match(ui.text('#dup-warning'), /already have Data Engineer at Acme Inc/);
  submit();
  assert.equal(ui.stored().length, 2);
});

test('editing an application does not warn about itself', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] } });
  ui.click('[data-edit="a"]');
  ui.setValue('#form [name=notes]', 'updated');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.equal(ui.stored()[0].notes, 'updated');
  assert.ok(ui.$('#dup-warning').hidden);
});

test('job links without https:// are accepted and normalised; junk is rejected', async () => {
  const ui = await boot();
  const submit = () => ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Dev');
  ui.setValue('#form [name=url]', 'javascript:alert(1)');
  submit();
  assert.equal(ui.stored(), undefined, 'not saved');
  assert.match(ui.$('#form [name=url]').validationMessage, /web link/);
  ui.setValue('#form [name=url]', 'linkedin.com/jobs/view/42');
  assert.equal(ui.$('#form [name=url]').validationMessage, '');
  submit();
  assert.equal(ui.stored()[0].url, 'https://linkedin.com/jobs/view/42');
});

test('applied and last-contact dates cannot be in the future', async () => {
  const ui = await boot();
  ui.click('#add');
  const applied = ui.$('#form [name=appliedOn]');
  assert.equal(applied.max, daysAgo(0));
  applied.value = daysAgo(-3);
  assert.equal(applied.checkValidity(), false);
  applied.value = daysAgo(1);
  assert.equal(applied.checkValidity(), true);
  assert.equal(ui.$('#form [name=lastContactOn]').max, daysAgo(0));
});

test('every action button says which application it acts on', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  for (const b of ui.$$('#agenda button, #agenda a.btn')) {
    const who = ui.document.getElementById(b.getAttribute('aria-describedby'));
    assert.ok(who && who.textContent.trim(), `agenda button "${b.textContent}" has a description`);
  }
  const row = ui.$$('#apps tr').find((r) => r.textContent.includes('Globex'));
  assert.equal(row.querySelector('[data-edit]').getAttribute('aria-label'), 'Edit Platform Engineer at Globex');
  assert.equal(row.querySelector('[data-del]').getAttribute('aria-label'), 'Delete Platform Engineer at Globex');
  assert.equal(row.querySelector('select').getAttribute('aria-label'), 'Status for Platform Engineer at Globex');
});

test('dialogs move focus in, and hand it back to the opener on close', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] } });
  ui.$('#add').focus();
  ui.click('#add');
  assert.equal(ui.document.activeElement.name, 'company');
  ui.click('#cancel');
  assert.equal(ui.document.activeElement.id, 'add');

  const edit = ui.$('[data-edit="a"]');
  edit.focus();
  ui.click(edit);
  assert.equal(ui.document.activeElement.name, 'role');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  // the row was re-rendered, focus lands on the new Edit button for the same application
  assert.equal(ui.document.activeElement.dataset.edit, 'a');
});

test('page has a skip link and labelled landmarks', async () => {
  const ui = await boot();
  const skip = ui.$('a.skip');
  assert.equal(skip.getAttribute('href'), '#main');
  assert.ok(ui.$('main#main'));
  for (const s of ui.$$('main section.card')) {
    const id = s.getAttribute('aria-labelledby');
    assert.ok(id && ui.document.getElementById(id), 'every card section is labelled');
  }
});

test('Import is a real, focusable button that opens the file picker', async () => {
  const ui = await boot();
  const btn = ui.$('#import-btn');
  assert.equal(btn.tagName, 'BUTTON');
  let opened = false;
  ui.$('#import').click = () => (opened = true);
  ui.click(btn);
  assert.ok(opened);
});

test('keyboard shortcuts work, but not while typing', async () => {
  const ui = await boot();
  const key = (k, target = ui.document.body) => target.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  key('/');
  assert.equal(ui.document.activeElement.id, 'search');
  key('n', ui.$('#search'));
  assert.ok(!ui.$('#editor').hasAttribute('open'), 'typing n in search does not open the editor');
  ui.document.activeElement.blur();
  key('b');
  assert.ok(!ui.$('#board').hidden);
  key('?');
  assert.ok(ui.$('#shortcuts').hasAttribute('open'));
  key('n');
  assert.ok(!ui.$('#editor').hasAttribute('open'), 'ignored while a dialog is open');
  ui.click('#shortcuts-close');
  key('n');
  assert.ok(ui.$('#editor').hasAttribute('open'));
});

test('theme can be forced light or dark from settings', async () => {
  const ui = await boot();
  ui.click('#open-settings');
  ui.setValue('#settings-form [name=theme]', 'dark', 'change');
  ui.$('#settings-form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.equal(ui.document.documentElement.dataset.theme, 'dark');
  const prefs = ui.window.localStorage.getItem('jobtrail.prefs');
  assert.equal(JSON.parse(prefs).theme, 'dark');
  const again = await boot({ storage: { 'jobtrail.prefs': prefs } });
  assert.equal(again.document.documentElement.dataset.theme, 'dark');
  again.click('#open-settings');
  again.setValue('#settings-form [name=theme]', 'system', 'change');
  again.$('#settings-form').dispatchEvent(new again.window.Event('submit', { cancelable: true }));
  assert.equal(again.document.documentElement.dataset.theme, undefined);
});

test('unexpected errors show one recovery message with a backup button', async () => {
  const ui = await boot();
  const origError = console.error;
  console.error = () => {};
  try {
    ui.window.dispatchEvent(new ui.window.ErrorEvent('error', { error: new Error('boom'), message: 'boom' }));
    ui.window.dispatchEvent(new ui.window.ErrorEvent('error', { error: new Error('again'), message: 'again' }));
  } finally {
    console.error = origError;
  }
  const errs = ui.$$('#toasts .toast.error');
  assert.equal(errs.length, 1);
  assert.ok([...errs[0].querySelectorAll('button')].some((b) => b.textContent === 'Download backup'));
});

test('first run shows a welcome card instead of empty stats', async () => {
  const ui = await boot();
  assert.ok(!ui.$('#welcome').hidden);
  assert.ok(ui.$('#stats').hidden);
  ui.click('[data-welcome="add"]');
  ui.setValue('#form [name=company]', 'Acme');
  ui.setValue('#form [name=role]', 'Dev');
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.ok(ui.$('#welcome').hidden);
  assert.ok(!ui.$('#stats').hidden);
});

test('demo mode never touches the real list', async () => {
  const real = [{ id: 'mine', company: 'My Co', role: 'Dev', status: 'applied', appliedOn: daysAgo(2), followUps: [] }];
  const ui = await boot({ url: 'http://localhost/?demo', storage: { 'jobtrail.apps': real } });
  assert.ok(!ui.$('#demo-banner').hidden);
  assert.match(ui.text('#apps'), /Globex/);
  assert.doesNotMatch(ui.text('#apps'), /My Co/);
  ui.setValue('[data-row-status]', 'withdrawn', 'change');
  assert.deepEqual(JSON.parse(ui.window.localStorage.getItem('jobtrail.apps')), real, 'real data untouched');
  const back = await boot({ storage: { 'jobtrail.apps': real } });
  assert.ok(back.$('#demo-banner').hidden);
  assert.match(back.text('#apps'), /My Co/);
});

test('bulk select, change status and delete with undo', async () => {
  const apps = ['A', 'B', 'C'].map((c, i) => ({ id: c, company: c, role: 'Dev', status: 'applied', appliedOn: daysAgo(i + 1), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': apps } });
  assert.ok(ui.$('#bulk').hidden);
  ui.setValue('[data-select="A"]', true, 'change');
  ui.setValue('[data-select="B"]', true, 'change');
  assert.equal(ui.text('#bulk-count'), '2 selected');
  assert.ok(ui.$('#select-all').indeterminate);
  ui.setValue('#bulk-status', 'withdrawn', 'change');
  assert.deepEqual(ui.stored().map((a) => a.status), ['withdrawn', 'withdrawn', 'applied']);
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  assert.deepEqual(ui.stored().map((a) => a.status), ['applied', 'applied', 'applied']);
  ui.setValue('#select-all', true, 'change');
  assert.equal(ui.text('#bulk-count'), '3 selected');
  ui.click('#bulk-delete');
  assert.equal(ui.stored().length, 0);
  ui.click(ui.$$('#toasts button').filter((b) => b.textContent === 'Undo').at(-1));
  assert.deepEqual(ui.stored().map((a) => a.id), ['A', 'B', 'C']);
});

test('weekly summary can be downloaded', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#download-report');
  const md = await ui.lastDownload();
  assert.match(md, /^# Job search:/);
  assert.match(md, /Interviews coming up[\s\S]*Backend Engineer at Northwind/);
});

test('long lists render 100 rows at a time', async () => {
  const apps = Array.from({ length: 230 }, (_, i) => ({ id: `a${i}`, company: `Co${i}`, role: 'Dev', status: 'applied', appliedOn: daysAgo(i % 30), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': apps } });
  assert.equal(ui.$$('#apps tr').length, 100);
  assert.equal(ui.text('#show-more'), 'Show 100 more (130 hidden)');
  ui.click('#show-more');
  ui.click('#show-more');
  assert.equal(ui.$$('#apps tr').length, 230);
  assert.ok(ui.$('#show-more').hidden);
  ui.setValue('#search', 'co1');
  assert.ok(ui.$$('#apps tr').length <= 100);
});

test('search on a big list waits for a pause in typing', async () => {
  const apps = Array.from({ length: 320 }, (_, i) => ({ id: `a${i}`, company: i === 7 ? 'Zebra' : `Co${i}`, role: 'Dev', status: 'applied', appliedOn: daysAgo(1), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': apps } });
  ui.setValue('#search', 'zeb');
  assert.equal(ui.$$('#apps tr').length, 100, 'not re-rendered on the keystroke');
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(ui.$$('#apps tr').length, 1);
});

test('settings show storage use, and a warning appears when nearly full', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [], notes: 'x'.repeat(10000) }] } });
  ui.click('#open-settings');
  assert.match(ui.text('#storage-usage'), /about 20 KB of this browser's ~5 MB/);
  ui.click('#settings-cancel');
  const big = 'y'.repeat(2_200_000); // ~4.4 MB as UTF-16
  ui.click('[data-edit="a"]');
  ui.setValue('#form [name=notes]', big);
  ui.$('#form').dispatchEvent(new ui.window.Event('submit', { cancelable: true }));
  assert.ok(ui.$$('#toasts .toast.error').some((t) => /over 80% full/.test(t.textContent)));
});

test('tab title shows how many things need attention', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  assert.match(ui.document.title, /^\(\d+\) jobtrail demo$/);
  const calm = await boot();
  assert.equal(calm.document.title, 'jobtrail');
});

test('backup reminder appears with enough data and goes away after a backup', async () => {
  const apps = Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, company: `C${i}`, role: 'Dev', status: 'applied', appliedOn: daysAgo(1), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': apps } });
  assert.ok(!ui.$('#backup-nudge').hidden);
  assert.match(ui.text('#backup-nudge'), /haven't downloaded a backup/);
  ui.click('#backup-now');
  assert.ok(ui.$('#backup-nudge').hidden);
  assert.ok(ui.downloads.some((d) => /jobtrail-backup-/.test(d.name || '')));
  const old = await boot({ storage: { 'jobtrail.apps': apps, 'jobtrail.prefs': JSON.stringify({ lastBackupOn: daysAgo(20) }) } });
  assert.match(old.text('#backup-nudge'), /last backup was 20 days ago/);
  const few = await boot({ storage: { 'jobtrail.apps': apps.slice(0, 2) } });
  assert.ok(few.$('#backup-nudge').hidden);
});

test('insights explain where closed applications ended', async () => {
  const apps = Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, company: `C${i}`, role: 'Dev', status: 'ghosted', appliedOn: daysAgo(40), followUps: [] }));
  const ui = await boot({ storage: { 'jobtrail.apps': apps } });
  assert.deepEqual([...ui.$('#outcomes tr').cells].map((c) => ui.text(c)), ['No reply', '6', '100%']);
  assert.match(ui.text('#outcome-tip'), /end without a reply/);
});

test('cancelling an edited form asks first; an untouched one just closes', async () => {
  const ui = await boot();
  let asked = 0;
  ui.window.confirm = globalThis.confirm = () => (asked++, false);
  ui.click('#add');
  ui.click('#cancel');
  assert.equal(asked, 0);
  assert.ok(!ui.$('#editor').hasAttribute('open'));
  ui.click('#add');
  ui.setValue('#form [name=company]', 'Half typed');
  ui.click('#cancel');
  assert.equal(asked, 1);
  assert.ok(ui.$('#editor').hasAttribute('open'), 'kept open when the user says no');
  const esc = new ui.window.Event('cancel', { cancelable: true });
  ui.$('#editor').dispatchEvent(esc);
  assert.ok(esc.defaultPrevented, 'Esc is blocked too');
  ui.window.confirm = globalThis.confirm = () => true;
  ui.click('#cancel');
  assert.ok(!ui.$('#editor').hasAttribute('open'));
});

test('drafted emails are signed with your name once it is set', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': { version: 3, settings: { yourName: 'Rajnish' }, apps: [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), followUps: [] }] } } });
  assert.match(ui.text('#agenda pre'), /Best, Rajnish$/);
  const href = decodeURIComponent(ui.$$('#agenda a').find((a) => a.href.startsWith('mailto:')).getAttribute('href'));
  assert.match(href, /Best,\nRajnish\n$/);
});

test('delete all data wipes applications and settings, with undo', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': { version: 3, settings: { weeklyGoal: 9 }, apps: [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [] }] } } });
  ui.click('#open-settings');
  ui.click('#wipe');
  const saved = JSON.parse(ui.window.localStorage.getItem('jobtrail.apps'));
  assert.deepEqual(saved.apps, []);
  assert.equal(saved.settings, undefined);
  assert.ok(!ui.$('#welcome').hidden);
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  const back = JSON.parse(ui.window.localStorage.getItem('jobtrail.apps'));
  assert.equal(back.apps.length, 1);
  assert.equal(back.settings.weeklyGoal, 9);
});

test('rows that need action carry a badge matching the today list', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const row = (name) => ui.$$('#apps tr').find((r) => r.textContent.includes(name));
  assert.equal(ui.text(row('Globex').querySelector('.due')), 'follow up');
  assert.equal(ui.text(row('Northwind').querySelector('.due')), 'interview soon');
  assert.equal(ui.text(row('Initech').querySelector('.due')), 'gone quiet');
});

test('"They replied" moves an application to screening and opens it', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), followUps: [] }] } });
  ui.click('[data-replied="g"]');
  const [a] = ui.stored();
  assert.equal(a.status, 'screening');
  assert.equal(a.respondedOn, daysAgo(0));
  assert.ok(ui.$('#editor').hasAttribute('open'));
  assert.ok(!ui.$('#form [name=nextInterview]').closest('label').hidden, 'interview fields are ready to fill');
});

test('notes can be deleted from the timeline', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(3), followUps: [], history: [{ on: daysAgo(3), type: 'created', to: 'applied' }, { on: daysAgo(1), type: 'note', text: 'oops' }] }] } });
  ui.click('[data-edit="a"]');
  assert.equal(ui.$$('#timeline .note-del').length, 1, 'only notes are deletable');
  ui.click('#timeline .note-del');
  assert.doesNotMatch(ui.text('#timeline'), /oops/);
  assert.equal(ui.stored()[0].history.length, 1);
});

test('"Add another role here" starts a new application at the same company', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Backend', contactName: 'Sam', location: 'Pune', status: 'interviewing', appliedOn: daysAgo(9), notes: 'secret', followUps: [] }] } });
  ui.click('#add');
  assert.ok(ui.$('#sibling').hidden, 'not offered for a brand new application');
  ui.click('[data-edit="a"]');
  ui.click('#sibling');
  assert.equal(ui.$('#form-title').textContent, 'Add application');
  assert.equal(ui.$('#form [name=company]').value, 'Acme');
  assert.equal(ui.$('#form [name=contactName]').value, 'Sam');
  assert.equal(ui.$('#form [name=role]').value, '');
  assert.equal(ui.$('#form [name=notes]').value, '');
  assert.equal(ui.$('#form [name=status]').value, 'applied');
  assert.equal(ui.document.activeElement.name, 'role');
});

test('pasting a job link on the page opens a prefilled editor', async () => {
  const ui = await boot();
  const paste = (text, target = ui.document.body) => {
    const e = new ui.window.Event('paste', { bubbles: true, cancelable: true });
    e.clipboardData = { getData: () => text };
    target.dispatchEvent(e);
    return e;
  };
  assert.ok(!paste('just some words').defaultPrevented);
  assert.ok(!ui.$('#editor').hasAttribute('open'));
  paste('https://jobs.ashbyhq.com/linear/abc');
  assert.ok(ui.$('#editor').hasAttribute('open'));
  assert.equal(ui.$('#form [name=url]').value, 'https://jobs.ashbyhq.com/linear/abc');
  assert.equal(ui.$('#form [name=company]').value, 'Linear');
  assert.equal(ui.document.activeElement.name, 'role');
});

test('board columns are labelled lists of cards', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#view-board');
  const col = ui.$('[data-col="applied"]');
  assert.equal(ui.document.getElementById(col.getAttribute('aria-labelledby')).firstChild.textContent.trim(), 'Applied');
  const list = col.querySelector('ul.cards');
  assert.ok(list);
  assert.ok([...list.children].every((li) => li.tagName === 'LI'));
});

test('the closed column on the board starts folded', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  ui.click('#view-board');
  const det = ui.$('[data-col="closed"] details');
  assert.ok(det && !det.open);
  assert.equal(ui.text(det.querySelector('summary')), 'Show 1');
  det.open = true;
  det.dispatchEvent(new ui.window.Event('toggle'));
  ui.setValue('#search', 'u'); // re-render
  assert.ok(ui.$('[data-col="closed"] details').open, 'stays open across re-renders');
});

test('logging a follow-up can be undone', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'g', company: 'Globex', role: 'SRE', status: 'applied', appliedOn: daysAgo(9), followUps: [] }] } });
  ui.click('[data-followed="g"]');
  assert.equal(ui.stored()[0].followUps.length, 1);
  ui.click(ui.$$('#toasts button').find((b) => b.textContent === 'Undo'));
  assert.equal(ui.stored()[0].followUps.length, 0);
  assert.match(ui.text('#agenda'), /Globex/);
});

test('a quiet today list says what is coming next', async () => {
  const ui = await boot({ storage: { 'jobtrail.apps': [{ id: 'a', company: 'Acme', role: 'Dev', status: 'applied', appliedOn: daysAgo(5), followUps: [] }] } });
  assert.equal(ui.text('#agenda'), 'Nothing needs you today. Next up in 2 days: Dev at Acme.');
});

test('ghost check links to a careers-page search for the company', async () => {
  const ui = await boot();
  ui.click('#add');
  assert.ok(ui.$('#careers-check').hidden);
  ui.setValue('#form [name=company]', 'Globex');
  ui.setValue('#form [name=role]', 'SRE');
  assert.ok(!ui.$('#careers-check').hidden);
  assert.match(ui.$('#careers-check').href, /q=Globex%20careers%20SRE$/);
});

test('search results are announced to screen readers', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  assert.equal(ui.text('#result-count'), '4 applications shown');
  ui.setValue('#search', 'globex');
  assert.equal(ui.text('#result-count'), '1 application shown');
  ui.setValue('#search', 'zzz');
  assert.equal(ui.text('#result-count'), '0 applications shown');
  assert.equal(ui.$('#result-count').getAttribute('aria-live'), 'polite');
});

test('ghost scores explain themselves without hovering', async () => {
  const ui = await boot({ url: 'http://localhost/?demo' });
  const row = ui.$$('#apps tr').find((r) => r.textContent.includes('Initech'));
  const pill = row.querySelector('button.pill');
  assert.match(pill.getAttribute('aria-label'), /^Ghost risk high, 100 out of 100: .*Reposted 3 times/);
  ui.click(pill);
  assert.ok(ui.$('#editor').hasAttribute('open'));
  assert.ok(ui.document.activeElement.closest('fieldset').querySelector('#ghost-live'));
  assert.ok(ui.$$('#ghost-reasons li').length >= 3);
});
