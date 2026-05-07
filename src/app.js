import { ghostScore } from './ghost.js';
import { STATUSES, agenda, stats, outcomes, nextAction, nextUp, DEFAULT_RULES } from './followup.js';
import { toCsv, fromCsv, toBackup, fromBackup, settingsFromBackup, mergeById, withoutDuplicates, findSimilar } from './io.js';
import { esc, safeUrl, mailtoLink, careersSearchUrl } from './util.js';
import { addDays, daysBetween } from './dates.js';
import { createStore, uid } from './store.js';
import { toast } from './toast.js';
import { timeline } from './timeline.js';
import { filterApps, groupCounts, sortApps, boardColumns, stageSince } from './view.js';
import { daysBetween as daysSince } from './dates.js';
import { upcomingInterviews, interviewsIcs } from './ics.js';
import { fromJobUrl } from './autofill.js';
import { extractKeywords } from './keywords.js';
import { weeklyReport } from './report.js';

const $ = (s) => document.querySelector(s);
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—');

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked by browser settings
  }
}

// ?demo runs on its own storage key, so sample data never mixes with your real list.
const DEMO = new URLSearchParams(location.search).has('demo');
const store = createStore({ storage: safeStorage(), key: DEMO ? 'jobtrail.demo' : undefined });
store.load();
let storageWarned = false;
// Browsers allow roughly 5 MB per site. Long pasted job descriptions are what fill it.
const QUOTA = 5 * 1024 * 1024;
let nearlyFullWarned = false;
store.subscribe((change) => {
  if (change.type !== 'error') {
    if (!nearlyFullWarned && store.usageBytes() > QUOTA * 0.8) {
      nearlyFullWarned = true;
      toast('Browser storage is over 80% full. Download a backup, and consider deleting old closed applications or long job descriptions.', {
        tone: 'error',
        timeout: 0,
        action: { label: 'Download backup', run: () => $('#backup').click() },
      });
    }
    return render();
  }
  // Persisting failed (private mode, storage blocked or full). Say so once, and offer a backup.
  if (storageWarned) return;
  storageWarned = true;
  toast("Couldn't save to this browser's storage. Changes will be lost when you close the tab.", {
    tone: 'error',
    timeout: 0,
    action: { label: 'Download backup', run: () => $('#backup').click() },
  });
});
const today = () => store.today();

// Another tab saved: reload so this tab doesn't overwrite it with stale data.
window.addEventListener('storage', (e) => {
  if (e.key === store.key) store.reload();
});
let editing = null;

// Ghost scores are cached per application and day; the signature catches in-place edits.
const ghostCache = new WeakMap();
function ghostOf(a) {
  const sig = `${today()}|${a.salary || ''}|${JSON.stringify(a.ghost || {})}`;
  const hit = ghostCache.get(a);
  if (hit && hit.sig === sig) return hit.g;
  const g = ghostScore({ ...(a.ghost || {}), salary: a.salary }, today());
  ghostCache.set(a, { sig, g });
  return g;
}

function render() {
  // First run: a welcome card instead of empty stats and tables.
  const empty = store.apps.length === 0;
  $('#welcome').hidden = !empty;
  $('#stats').hidden = empty;
  $('#insights').hidden = empty;
  renderStats();
  renderInsights();
  renderAgenda();
  renderTable();
}

function renderStats() {
  const s = stats(store.apps);
  const goal = store.settings.weeklyGoal;
  const cells = [
    [s.sent, 'applications sent'],
    goal ? [`${s.thisWeek}/${goal}`, 'weekly goal (last 7 days)'] : [s.thisWeek, 'in the last 7 days'],
    [pct(s.responseRate), 'got a response'],
    [pct(s.interviewRate), 'reached interview'],
    [pct(s.ghostRate), 'ghosted you'],
    [s.medianDaysToResponse == null ? '—' : `${s.medianDaysToResponse}d`, 'median time to reply'],
  ];
  $('#stats').innerHTML = cells
    .map(([v, l], i) => {
      const bar = i === 1 && goal ? `<progress max="${goal}" value="${Math.min(s.thisWeek, goal)}" aria-label="Weekly goal progress"></progress>` : '';
      return `<div class="stat${i === 1 && goal && s.thisWeek >= goal ? ' done' : ''}"><b>${esc(v)}</b><span>${l}</span>${bar}</div>`;
    })
    .join('');
}

function renderInsights() {
  const s = stats(store.apps);
  const f = s.funnel;
  const rows = [['Applied', f.sent], ['Got a reply', f.responded], ['Interviewed', f.interviews], ['Offer', f.offers]];
  $('#funnel').innerHTML = rows
    .map(([label, n]) => {
      const p = f.sent ? n / f.sent : 0;
      return `<tr><th scope="row">${label}</th><td class="num">${n}</td><td class="bar-cell"><span class="bar" style="width:${Math.round(p * 100)}%"></span><span class="pct">${pct(p)}</span></td></tr>`;
    })
    .join('');
  const o = outcomes(store.apps);
  const closed = Object.values(o).reduce((x, y) => x + y, 0);
  $('#outcomes').innerHTML = closed
    ? Object.entries(o)
        .map(([label, n]) => `<tr><th scope="row">${label}</th><td class="num">${n}</td><td class="bar-cell"><span class="bar" style="width:${Math.round((n / closed) * 100)}%"></span><span class="pct">${pct(n / closed)}</span></td></tr>`)
        .join('')
    : '<tr><td class="empty">Nothing closed yet.</td></tr>';
  const top = closed >= 5 ? Object.entries(o).sort((a, b) => b[1] - a[1])[0][0] : null;
  $('#outcome-tip').textContent =
    top === 'No reply'
      ? 'Most end without a reply. Tailoring your resume, applying earlier, or getting referrals usually helps more than applying to more jobs.'
      : top === 'After interviewing'
        ? 'You get interviews but not offers. Practising interviews and asking for feedback is where to focus.'
        : top === 'After a reply'
          ? 'Most end after a first call. Check how you pitch yourself in screens, and your salary expectations.'
          : '';
  const src = Object.entries(s.bySource).sort((a, b) => b[1].sent - a[1].sent);
  $('#sources').innerHTML = src.length
    ? src
        .map(([name, v]) => `<tr><th scope="row">${esc(s.sourceLabels[name] || name)}</th><td class="num">${v.sent}</td><td class="num">${pct(v.responded / v.sent)}</td><td class="num">${pct((v.interviews || 0) / v.sent)}</td></tr>`)
        .join('')
    : '<tr><td colspan="4" class="empty">Add a source to your applications to compare them.</td></tr>';
}

// Data only lives in this browser, so nudge for a backup every couple of weeks once there's something to lose.
function renderBackupNudge() {
  const el = $('#backup-nudge');
  const last = prefs.lastBackupOn;
  const since = last ? daysSince(last, today()) : null;
  const due = !DEMO && store.apps.length >= 5 && (since == null || since >= 14);
  el.hidden = !due;
  if (due) {
    el.innerHTML = `${since == null ? "You haven't downloaded a backup yet." : `Your last backup was ${since} days ago.`} jobtrail only stores data in this browser, so clearing site data would erase it. <button type="button" class="small" id="backup-now">Download backup</button>`;
  }
}

/** Add the user's name under the sign-off ("Best,") if they've set one. */
function signed(tpl) {
  const name = store.settings.yourName;
  return tpl && name ? { ...tpl, body: tpl.body.replace(/,\n$/, `,\n${name}\n`) } : tpl;
}

function renderAgenda() {
  renderBackupNudge();
  const upcoming = upcomingInterviews(store.apps, today());
  $('#ics').hidden = !upcoming.length;
  $('#ics').textContent = `Add ${upcoming.length === 1 ? 'interview' : `${upcoming.length} interviews`} to calendar`;
  const items = agenda(store.apps, new Date(), store.settings.rules).map((x) => ({ ...x, action: { ...x.action, template: signed(x.action.template) } }));
  // "(3) jobtrail" in the tab, so a pinned tab shows when something needs you.
  document.title = `${items.length ? `(${items.length}) ` : ''}${DEMO ? 'jobtrail demo' : 'jobtrail'}`;
  if (!items.length) {
    const upcoming = store.apps.length ? nextUp(store.apps, new Date(), store.settings.rules) : null;
    const hint = upcoming ? ` Next up ${upcoming.inDays === 1 ? 'tomorrow' : `in ${upcoming.inDays} days`}: ${esc(upcoming.app.role)} at ${esc(upcoming.app.company)}.` : '';
    $('#agenda').innerHTML = `<li class="empty">${store.apps.length ? `Nothing needs you today.${hint}` : 'Add your first application to get started.'}</li>`;
    return;
  }
  $('#agenda').innerHTML = items
    .map(({ app, action }) => {
      const email = action.template
        ? `<details><summary>Draft email</summary><pre><b>Subject:</b> ${esc(action.template.subject)}\n\n${esc(action.template.body)}</pre></details>`
        : '';
      const btns =
        action.kind === 'follow-up'
          ? `${action.template ? `<a aria-describedby="who-${app.id}" class="btn small" href="${esc(mailtoLink(app.contactEmail, action.template.subject, action.template.body))}">${app.contactEmail ? 'Email ' + esc(app.contactName || app.contactEmail) : 'Open in email app'}</a><button aria-describedby="who-${app.id}" class="small" data-copy="${app.id}">Copy email</button>` : ''}<button aria-describedby="who-${app.id}" class="small" data-followed="${app.id}">I followed up</button>${app.status === 'applied' ? `<button aria-describedby="who-${app.id}" class="small" data-replied="${app.id}">They replied</button>` : ''}`
          : action.kind === 'close'
            ? `<button aria-describedby="who-${app.id}" class="small" data-status="${app.id}:ghosted">Mark ghosted</button>`
            : action.kind === 'decide'
              ? `<button aria-describedby="who-${app.id}" class="small" data-edit="${app.id}">Open</button>`
            : action.kind === 'interview'
              ? `<button aria-describedby="who-${app.id}" class="small" data-edit="${app.id}">Open notes</button>`
              : `<button aria-describedby="who-${app.id}" class="small" data-status="${app.id}:applied">Mark applied</button><button aria-describedby="who-${app.id}" class="small" data-status="${app.id}:withdrawn">Archive</button>`;
      return `<li class="u${action.urgency}">
        <div class="who" id="who-${app.id}">${esc(app.role)} <span class="co">· ${esc(app.company)}</span></div>
        <div class="what">${esc(action.text)}</div>
        <div class="btns">${btns}<button aria-describedby="who-${app.id}" class="small ghost-btn" data-snooze="${app.id}">Snooze 3 days</button></div>${email}</li>`;
    })
    .join('');
}

function renderFilter() {
  const sel = $('#filter');
  const c = groupCounts(store.apps);
  const opt = (v, label) => `<option value="${v}">${label} (${c[v] || 0})</option>`;
  sel.innerHTML =
    opt('open', 'Open') + opt('all', 'All') + opt('closed', 'Closed') +
    `<optgroup label="By status">${STATUSES.map((st) => opt(st, st[0].toUpperCase() + st.slice(1))).join('')}</optgroup>`;
  sel.value = filterValue;
  if (sel.value !== filterValue) sel.value = filterValue = 'open'; // stale preference
}

const MODE = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' };
// View preferences are per browser (not part of your data or backups).
const PREFS = 'jobtrail.prefs';
const prefs = (() => {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS)) || {};
  } catch {
    return {};
  }
})();
function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}
applyTheme(prefs.theme);

function savePrefs() {
  try {
    window.localStorage.setItem(PREFS, JSON.stringify({ filter: filterValue, sort, view, theme: prefs.theme, lastBackupOn: prefs.lastBackupOn }));
  } catch {
    /* not important enough to warn about */
  }
}

let filterValue = typeof prefs.filter === 'string' ? prefs.filter : 'open';
const sort = { key: 'applied', dir: 'desc', ...(prefs.sort || {}) };

document.querySelector('#table-view thead').addEventListener('click', (e) => {
  const th = e.target.closest('th[data-sort]');
  if (!th) return;
  const key = th.dataset.sort;
  // First click: the most useful direction for that column; second click flips it.
  sort.dir = sort.key === key ? (sort.dir === 'asc' ? 'desc' : 'asc') : key === 'role' || key === 'status' ? 'asc' : 'desc';
  sort.key = key;
  savePrefs();
  renderTable();
});

// Screen readers hear how many results a search or filter left, without re-reading the table.
let lastCount = null;
function announceCount(n) {
  if (n === lastCount) return;
  lastCount = n;
  $('#result-count').textContent = `${n} application${n === 1 ? '' : 's'} shown`;
}

let view = 'table';

function setView(v) {
  view = v;
  savePrefs();
  $('#view-table').setAttribute('aria-pressed', String(v === 'table'));
  $('#view-board').setAttribute('aria-pressed', String(v === 'board'));
  $('#table-view').hidden = v !== 'table';
  $('#board').hidden = v !== 'board';
  renderTable();
}
$('#view-table').addEventListener('click', () => setView('table'));
$('#view-board').addEventListener('click', () => setView('board'));

const TITLE = (s) => s[0].toUpperCase() + s.slice(1);

function card(a) {
  const g = ghostOf(a);
  const since = stageSince(a);
  const days = since ? daysSince(since, today()) : null;
  return `<li class="job-card" data-id="${a.id}" draggable="true">
    <h4><button type="button" class="linkish" data-edit="${a.id}">${esc(a.role)}</button></h4>
    <div class="co">${esc(a.company)}</div>
    <div class="meta">${days != null ? `<span title="Days in this stage">${days}d</span>` : ''}<span class="pill ${g.level}">${g.level}</span></div>
    <label class="sr-only" for="st-${a.id}">Status for ${esc(a.role)} at ${esc(a.company)}</label>
    <select id="st-${a.id}" data-row-status="${a.id}">${STATUSES.map((s) => `<option value="${s}" ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
  </li>`;
}

// Closed applications pile up; keep that column folded unless asked.
let closedOpen = false;
$('#board').addEventListener('toggle', (e) => {
  if (!e.target.classList?.contains('closed-list')) return;
  closedOpen = e.target.open;
  e.target.querySelector('summary').textContent = `${closedOpen ? 'Hide' : 'Show'} ${e.target.querySelectorAll('.job-card').length}`;
}, true);

function renderBoard(list) {
  const cols = boardColumns(list);
  $('#board').innerHTML = Object.entries(cols)
    .map(([k, items]) => `<section class="col" data-col="${k}" aria-labelledby="col-${k}">
      <h3 id="col-${k}">${TITLE(k)} <span class="count" aria-label="${items.length} applications">${items.length}</span></h3>
      ${!items.length ? '<p class="empty">Nothing here</p>'
        : k === 'closed'
          ? `<details class="closed-list"${closedOpen ? ' open' : ''}><summary>${closedOpen ? 'Hide' : 'Show'} ${items.length}</summary><ul class="cards" aria-labelledby="col-${k}">${items.map(card).join('')}</ul></details>`
          : `<ul class="cards" aria-labelledby="col-${k}">${items.map(card).join('')}</ul>`}
    </section>`)
    .join('');
}

// Drag and drop between open stages. The status menu on each card is the keyboard equivalent.
let dragging = null;
const boardEl = $('#board');
boardEl.addEventListener('dragstart', (e) => {
  const c = e.target.closest?.('.job-card');
  if (!c) return;
  dragging = c.dataset.id;
  c.classList.add('dragging');
  e.dataTransfer?.setData('text/plain', dragging);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
});
boardEl.addEventListener('dragend', () => {
  dragging = null;
  for (const el of boardEl.querySelectorAll('.dragging, .drop-target')) el.classList.remove('dragging', 'drop-target');
});
boardEl.addEventListener('dragover', (e) => {
  const col = e.target.closest?.('.col');
  if (!col || col.dataset.col === 'closed' || !dragging) return;
  e.preventDefault(); // allow drop
  for (const el of boardEl.querySelectorAll('.drop-target')) if (el !== col) el.classList.remove('drop-target');
  col.classList.add('drop-target');
});
boardEl.addEventListener('drop', (e) => {
  const col = e.target.closest?.('.col');
  const id = e.dataTransfer?.getData('text/plain') || dragging;
  dragging = null;
  if (!col || !id || col.dataset.col === 'closed') return;
  e.preventDefault();
  const app = store.find(id);
  if (app && app.status !== col.dataset.col) {
    const before = store.snapshot(id);
    store.setStatus(id, col.dataset.col);
    toast(`Moved ${app.role} to ${col.dataset.col}`, { action: { label: 'Undo', run: () => store.revert(before) } });
  }
});

function renderTable() {
  renderFilter();
  if (view === 'board') {
    // The board shows every stage, so it ignores the open/closed filter but honours search.
    return renderBoard(sortApps(filterApps(store.apps, { group: 'all', query: $('#search').value }), sort));
  }
  const f = filterValue;
  const query = $('#search').value;
  const rows = sortApps(filterApps(store.apps, { group: f, query }), { ...sort, scoreOf: (a) => ghostOf(a).score });
  for (const th of document.querySelectorAll('#table-view th[data-sort]')) {
    if (th.dataset.sort === sort.key) th.setAttribute('aria-sort', sort.dir === 'asc' ? 'ascending' : 'descending');
    else th.removeAttribute('aria-sort');
  }
  if (!rows.length) {
    const what = query.trim() ? `matching “${esc(query.trim())}”` : '';
    announceCount(0);
    $('#apps').innerHTML = `<tr><td colspan="6" class="empty">No ${f === 'all' ? '' : f + ' '}applications ${what}.</td></tr>`;
    return;
  }
  announceCount(rows.length);
  // Long lists render in pages: thousands of rows make every keystroke slow.
  const page = rows.slice(0, limit);
  shown = page.map((a) => a.id);
  const more = $('#show-more');
  more.hidden = rows.length <= limit;
  more.textContent = `Show ${Math.min(PAGE, rows.length - limit)} more (${rows.length - limit} hidden)`;
  $('#apps').innerHTML = page
    .map((a) => {
      const g = ghostOf(a);
      const href = safeUrl(a.url);
      const title = href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(a.role)}</a>` : esc(a.role);
      const next = !a.snoozedUntil || daysSince(a.snoozedUntil, today()) >= 0 ? nextAction(a, new Date(), store.settings.rules) : null;
      const due = next ? `<span class="due u${next.urgency}" title="${esc(next.text)}">${DUE_LABEL[next.kind] || 'due'}</span>` : '';
      return `<tr${selected.has(a.id) ? ' class="selected"' : ''}>
        <td class="sel"><input type="checkbox" data-select="${a.id}" ${selected.has(a.id) ? 'checked' : ''} aria-label="Select ${esc(a.role)} at ${esc(a.company)}"></td>
        <td>${title} ${due}<div class="co">${[a.company, a.location, MODE[a.workMode], a.source].filter(Boolean).map(esc).join(' · ')}</div></td>
        <td><select data-row-status="${a.id}" aria-label="Status for ${esc(a.role)} at ${esc(a.company)}">${STATUSES.map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
        <td data-label="Applied">${fmt(a.appliedOn)}</td>
        <td data-label="Ghost risk"><button type="button" class="pill ${g.level}" data-ghost="${a.id}" title="${esc(g.reasons.map((r) => r.text).join('\n'))}" aria-label="Ghost risk ${g.level}, ${g.score} out of 100${g.reasons.length ? `: ${esc(g.reasons.map((r) => r.text).join(' '))}` : ''}. Open the ghost check.">${g.level} · ${g.score}</button></td>
        <td class="actions"><button class="small" data-edit="${a.id}" aria-label="Edit ${esc(a.role)} at ${esc(a.company)}">Edit</button> <button class="small" data-del="${a.id}" aria-label="Delete ${esc(a.role)} at ${esc(a.company)}" title="Delete">✕</button></td>
      </tr>`;
    })
    .join('');
  renderBulk();
}

const DUE_LABEL = { 'follow-up': 'follow up', close: 'gone quiet', apply: 'apply', interview: 'interview soon', decide: 'decide' };
const PAGE = 100;
let limit = PAGE;
$('#show-more').addEventListener('click', () => {
  limit += PAGE;
  renderTable();
});
// A new search or filter starts from the top again.
$('#search').addEventListener('input', () => (limit = PAGE));
$('#filter').addEventListener('change', () => (limit = PAGE));

// ---------- bulk selection ----------
const selected = new Set();
let shown = [];
$('#bulk-status').innerHTML += STATUSES.map((s) => `<option value="${s}">${s}</option>`).join('');

function renderBulk() {
  for (const id of [...selected]) if (!store.find(id)) selected.delete(id);
  const n = selected.size;
  $('#bulk').hidden = n === 0 || view !== 'table';
  $('#bulk-count').textContent = `${n} selected`;
  const all = $('#select-all');
  const visibleSel = shown.filter((id) => selected.has(id)).length;
  all.checked = shown.length > 0 && visibleSel === shown.length;
  all.indeterminate = visibleSel > 0 && visibleSel < shown.length;
}

document.addEventListener('change', (e) => {
  const id = e.target.dataset?.select;
  if (id) {
    if (e.target.checked) selected.add(id);
    else selected.delete(id);
    e.target.closest('tr')?.classList.toggle('selected', e.target.checked);
    renderBulk();
  } else if (e.target.id === 'select-all') {
    for (const sid of shown) e.target.checked ? selected.add(sid) : selected.delete(sid);
    renderTable();
  }
});

$('#bulk-status').addEventListener('change', (e) => {
  const status = e.target.value;
  if (!status) return;
  const ids = [...selected];
  const before = ids.map((id) => store.snapshot(id));
  store.batch(() => ids.forEach((id) => store.setStatus(id, status)));
  e.target.value = '';
  toast(`Marked ${ids.length} as ${status}`, { action: { label: 'Undo', run: () => store.batch(() => before.forEach((s) => store.revert(s))) } });
});

$('#bulk-delete').addEventListener('click', () => {
  const removed = store.apps.map((a, i) => [a, i]).filter(([a]) => selected.has(a.id));
  store.batch(() => removed.forEach(([a]) => store.remove(a.id)));
  selected.clear();
  renderBulk();
  toast(`Deleted ${removed.length} application${removed.length === 1 ? '' : 's'}`, {
    action: { label: 'Undo', run: () => store.batch(() => removed.forEach(([a, i]) => store.restore(a, i))) },
  });
});

$('#bulk-clear').addEventListener('click', () => {
  selected.clear();
  renderTable();
});

// ---------- dialogs: focus in on open, back where it came from on close ----------
const returnFocus = new WeakMap();

function openDialog(dlg, first) {
  const opener = document.activeElement;
  // Rows re-render after a save, so remember how to find the opener again, not just the node.
  returnFocus.set(dlg, { el: opener, edit: opener?.dataset?.edit, id: opener?.id });
  if (dlg.showModal) dlg.showModal();
  else dlg.setAttribute('open', '');
  first?.focus();
}

function closeDialog(dlg) {
  if (dlg.close) dlg.close();
  else dlg.removeAttribute('open');
  const r = returnFocus.get(dlg);
  const target =
    (r?.el && document.contains(r.el) && r.el) ||
    (r?.edit && document.querySelector(`[data-edit="${CSS.escape(r.edit)}"]`)) ||
    (r?.id && document.getElementById(r.id)) ||
    $('#add');
  target?.focus();
}

// ---------- editor ----------
const FIELDS = ['company', 'role', 'url', 'source', 'status', 'appliedOn', 'lastContactOn', 'contactName', 'contactEmail', 'location', 'workMode', 'salary', 'applyBy', 'offerDeadline', 'nextInterview', 'interviewNote', 'notes'];
const form = $('#form');
form.elements.status.innerHTML = STATUSES.map((s) => `<option>${s}</option>`).join('');

const SHARED = ['company', 'source', 'location', 'workMode', 'contactName', 'contactEmail'];

function openEditor(app, prefill = null) {
  editing = app?.id || null;
  $('#form-title').textContent = app ? 'Edit application' : 'Add application';
  form.reset();
  $('#dup-warning').hidden = true;
  delete $('#dup-warning').dataset.for;
  // Things that already happened can't be in the future (a typo there breaks every day count).
  for (const k of ['appliedOn', 'lastContactOn']) form.elements[k].max = today();
  const a = app || { status: 'applied', appliedOn: today(), ...(prefill || {}) };
  $('#sibling').hidden = !app;
  for (const k of FIELDS) {
    form.elements[k].value = a[k] || '';
  }
  const g = a.ghost || {};
  for (const k of ['repostCount', 'applicants', 'description']) form.elements[k].value = g[k] ?? '';
  form.elements.postedDaysAgo.value = g.postedOn ? Math.max(0, daysBetween(g.postedOn, today())) : '';
  form.elements.salaryListed.value = g.salaryListed === true ? 'yes' : g.salaryListed === false ? 'no' : '';
  form.elements.companyCareersPage.value = g.companyCareersPage || 'unknown';
  form.elements.recentLayoffs.checked = !!g.recentLayoffs;
  form.elements.hiringManagerNamed.checked = !!g.hiringManagerNamed;
  updateGhostPreview();
  syncStatusFields();
  renderTimeline();
  pristine = formState();
  openDialog($('#editor'), app ? form.elements.role : form.elements.company);
}

/** Only show the date fields that make sense for the chosen status. Values are kept either way. */
function syncStatusFields() {
  const status = form.elements.status.value;
  for (const label of form.querySelectorAll('[data-for]')) label.hidden = !label.dataset.for.split(' ').includes(status);
}
form.elements.status.addEventListener('change', syncStatusFields);

// Pasting a job link fills company and source if they're still empty.
form.elements.url.addEventListener('input', () => form.elements.url.setCustomValidity(''));
form.elements.url.addEventListener('change', () => {
  const guess = fromJobUrl(form.elements.url.value.trim());
  const filled = [];
  for (const k of ['company', 'source']) {
    if (guess[k] && !form.elements[k].value.trim()) {
      form.elements[k].value = guess[k];
      filled.push(k);
    }
  }
  if (filled.length) toast(`Filled in ${filled.join(' and ')} from the link. Check it's right.`);
});

function renderTimeline() {
  const app = editing && store.find(editing);
  $('#activity').hidden = !app;
  if (!app) return;
  $('#timeline').innerHTML = timeline(app)
    .map((e) => `<li><time datetime="${esc(e.on)}">${fmt(e.on)}</time><span>${esc(e.text)}</span>${e.index != null ? `<button type="button" class="note-del" data-note="${e.index}" aria-label="Delete note: ${esc(e.text)}">✕</button>` : ''}</li>`)
    .join('');
}

function addNote() {
  const input = $('#note-input');
  if (editing && store.note(editing, input.value)) {
    input.value = '';
    renderTimeline();
  }
  input.focus();
}
$('#note-add').addEventListener('click', addNote);
$('#timeline').addEventListener('click', (e) => {
  const i = e.target.dataset.note;
  if (i == null || !editing) return;
  store.removeNote(editing, Number(i));
  renderTimeline();
  $('#note-input').focus();
});
$('#note-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault(); // don't submit the whole form
    addNote();
  }
});

function closeEditor() {
  closeDialog($('#editor'));
}

// Snapshot of the form when it opened, to tell whether there's anything to lose.
let pristine = '';
const formState = () => JSON.stringify([...form.elements].filter((el) => el.name).map((el) => (el.type === 'checkbox' ? el.checked : el.value)));
function confirmDiscard() {
  return formState() === pristine || confirm('Discard your changes to this application?');
}
// Esc fires "cancel" on the dialog.
$('#editor').addEventListener('cancel', (e) => {
  if (!confirmDiscard()) e.preventDefault();
});

function ghostFromForm() {
  const e = form.elements;
  const n = (v) => (v === '' ? null : Number(v));
  return {
    postedOn: e.postedDaysAgo.value === '' ? undefined : addDays(today(), -Math.max(0, Number(e.postedDaysAgo.value))),
    repostCount: n(e.repostCount.value),
    applicants: n(e.applicants.value),
    salaryListed: e.salaryListed.value === '' ? undefined : e.salaryListed.value === 'yes',
    companyCareersPage: e.companyCareersPage.value,
    recentLayoffs: e.recentLayoffs.checked,
    hiringManagerNamed: e.hiringManagerNamed.checked,
    description: e.description.value,
  };
}

function renderKeywords() {
  const k = extractKeywords(form.elements.description.value);
  const bits = [];
  if (k.years != null) bits.push(`asks for ${k.years}+ years`);
  if (k.degree) bits.push('mentions a degree');
  if (k.visa) bits.push(`visa sponsorship ${k.visa}`);
  $('#keywords').innerHTML = k.skills.length || bits.length
    ? `<span class="kw-label">Mentions:</span> ${k.skills.map((s) => `<span class="chip">${esc(s)}</span>`).join(' ')}${bits.length ? ` <span class="kw-req">${esc(bits.join(' · '))}</span>` : ''}`
    : '';
}

function updateCareersLink() {
  const c = form.elements.company.value.trim();
  const link = $('#careers-check');
  link.hidden = !c;
  if (c) link.href = careersSearchUrl(c, form.elements.role.value);
}
form.elements.company.addEventListener('input', updateCareersLink);
form.elements.role.addEventListener('input', updateCareersLink);

function updateGhostPreview() {
  renderKeywords();
  updateCareersLink();
  const g = ghostScore({ ...ghostFromForm(), salary: form.elements.salary.value }, today());
  const pill = $('#ghost-live');
  pill.className = `pill ${g.level}`;
  pill.textContent = `${g.level} risk · ${g.score}`;
  $('#ghost-reasons').innerHTML = g.reasons.map((r) => `<li>${esc(r.text)}</li>`).join('');
}

form.addEventListener('input', (e) => {
  if (e.target.closest('fieldset') || e.target.name === 'salary') updateGhostPreview();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const el = form.elements;
  const data = {};
  for (const k of FIELDS) data[k] = el[k].value.trim();
  if (data.url) {
    const clean = safeUrl(data.url);
    if (!clean) {
      el.url.setCustomValidity('That doesn\'t look like a web link.');
      el.url.reportValidity?.();
      return;
    }
    data.url = clean;
  }
  data.ghost = ghostFromForm();
  // Warn once about a likely duplicate; submitting again saves anyway.
  const similar = findSimilar(store.apps, data, editing);
  const warn = $('#dup-warning');
  if (similar && warn.dataset.for !== similar.id) {
    warn.dataset.for = similar.id;
    warn.innerHTML = `You already have ${esc(similar.role)} at ${esc(similar.company)} (${esc(similar.status)}). Save again to add it anyway, or <button type="button" class="small" data-edit="${similar.id}">open the existing one</button>.`;
    warn.hidden = false;
    return;
  }
  if (editing) store.update(editing, data);
  else store.add(data);
  closeEditor();
});

// Same company, different role: carry over what's shared and start the rest fresh.
$('#sibling').addEventListener('click', () => {
  if (!confirmDiscard()) return;
  const from = store.find(editing);
  const prefill = Object.fromEntries(SHARED.map((k) => [k, from?.[k] || '']));
  openEditor(null, prefill);
  form.elements.role.focus();
});

$('#cancel').addEventListener('click', () => {
  if (confirmDiscard()) closeEditor();
});
$('#add').addEventListener('click', () => openEditor(null));
$('#filter').addEventListener('change', (e) => {
  filterValue = e.target.value;
  savePrefs();
  renderTable();
});
// Small lists update instantly; big ones wait for a pause in typing.
let searchTimer;
$('#search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  if (store.apps.length < 300) renderTable();
  else searchTimer = setTimeout(renderTable, 150);
});

// ---------- row + agenda actions ----------
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.dataset.edit) openEditor(store.find(t.dataset.edit));
  else if (t.dataset.del) {
    const i = store.apps.findIndex((a) => a.id === t.dataset.del);
    const removed = store.remove(t.dataset.del);
    if (removed) toast(`Deleted ${removed.role} at ${removed.company}`, { action: { label: 'Undo', run: () => store.restore(removed, i) } });
  } else if (t.dataset.replied) {
    const before = store.snapshot(t.dataset.replied);
    const app = store.setStatus(t.dataset.replied, 'screening');
    toast(`Moved ${app.role} at ${app.company} to screening`, { action: { label: 'Undo', run: () => store.revert(before) } });
    openEditor(store.find(app.id)); // most replies come with a call to schedule
  } else if (t.dataset.ghost) {
    // Tap or keyboard: open the editor at the ghost check, where every reason is listed.
    openEditor(store.find(t.dataset.ghost));
    const fs = $('#ghost-live').closest('fieldset');
    fs.scrollIntoView({ block: 'center' });
    fs.querySelector('input, select, textarea')?.focus();
  } else if (t.dataset.snooze) {
    const before = store.snapshot(t.dataset.snooze);
    const app = store.snooze(t.dataset.snooze, 3);
    toast(`Snoozed ${app.role} at ${app.company} for 3 days`, { action: { label: 'Undo', run: () => store.revert(before) } });
  } else if (t.dataset.followed) {
    const before = store.snapshot(t.dataset.followed);
    const app = store.followUp(t.dataset.followed);
    toast(`Logged a follow-up to ${app.company}`, { action: { label: 'Undo', run: () => store.revert(before) } });
  } else if (t.dataset.status) {
    const [id, status] = t.dataset.status.split(':');
    store.setStatus(id, status);
  } else if (t.dataset.copy) {
    const item = agenda(store.apps, new Date(), store.settings.rules).find((x) => x.app.id === t.dataset.copy);
    const tpl = signed(item?.action.template);
    if (!tpl) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${tpl.subject}\n\n${tpl.body}`);
      t.textContent = 'Copied ✓';
    } catch {
      t.closest('li').querySelector('details').open = true;
    }
  }
});

document.addEventListener('change', (e) => {
  const id = e.target.dataset.rowStatus;
  if (!id) return;
  store.setStatus(id, e.target.value);
});

// ---------- settings ----------
const settingsForm = $('#settings-form');
const RULE_KEYS = Object.keys(DEFAULT_RULES);

function fillSettings(s) {
  for (const k of RULE_KEYS) settingsForm.elements[k].value = s.rules[k];
  settingsForm.elements.weeklyGoal.value = s.weeklyGoal || 0;
  settingsForm.elements.yourName.value = s.yourName || '';
  settingsForm.elements.theme.value = prefs.theme || 'system';
  const used = store.usageBytes();
  $('#storage-usage').textContent = `Your data uses about ${used < 1024 * 1024 ? `${Math.max(1, Math.round(used / 1024))} KB` : `${(used / 1024 / 1024).toFixed(1)} MB`} of this browser's ~5 MB.`;
}

function showDialog(dlg) {
  openDialog(dlg, dlg.querySelector('input, select, textarea'));
}
function hideDialog(dlg) {
  closeDialog(dlg);
}

$('#open-settings').addEventListener('click', () => {
  fillSettings(store.settings);
  showDialog($('#settings'));
});
$('#settings-cancel').addEventListener('click', () => hideDialog($('#settings')));
$('#wipe').addEventListener('click', () => {
  const n = store.apps.length;
  if (!confirm(`Delete all ${n} application${n === 1 ? '' : 's'} and your settings from this browser?`)) return;
  const before = store.dump();
  store.clearAll();
  hideDialog($('#settings'));
  toast('All data deleted', { timeout: 15000, action: { label: 'Undo', run: () => store.undump(before) } });
});
$('#settings-reset').addEventListener('click', () => fillSettings({ ...store.settings, rules: DEFAULT_RULES, weeklyGoal: 0 }));
settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const rules = {};
  for (const k of RULE_KEYS) rules[k] = Math.max(0, Math.round(Number(settingsForm.elements[k].value) || DEFAULT_RULES[k]));
  store.updateSettings({ rules, weeklyGoal: Math.max(0, Math.round(Number(settingsForm.elements.weeklyGoal.value) || 0)), yourName: settingsForm.elements.yourName.value.trim() });
  // Theme is a per-device preference, not part of your data.
  prefs.theme = settingsForm.elements.theme.value;
  applyTheme(prefs.theme);
  savePrefs();
  hideDialog($('#settings'));
  toast('Settings saved');
});

// Expand insights when printing so the report includes them.
window.addEventListener('beforeprint', () => ($('#insights').open = true));

// ---------- weekly summary ----------
const report = () => weeklyReport(store.apps, today(), store.settings.rules);
$('#copy-report').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(report());
    toast('Weekly summary copied');
  } catch {
    download(report(), `jobtrail-week-${today()}.md`, 'text/markdown');
    toast("Couldn't use the clipboard, so the summary was downloaded instead");
  }
});
$('#download-report').addEventListener('click', () => download(report(), `jobtrail-week-${today()}.md`, 'text/markdown'));

// ---------- paste a job link anywhere to add it ----------
document.addEventListener('paste', (e) => {
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
  const text = (e.clipboardData?.getData('text') || '').trim();
  if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/\S*$/i.test(text) || !safeUrl(text)) return;
  e.preventDefault();
  openEditor(null);
  form.elements.url.value = safeUrl(text);
  form.elements.url.dispatchEvent(new Event('change'));
  form.elements.role.focus();
});

// ---------- keyboard shortcuts ----------
$('#shortcuts-close').addEventListener('click', () => closeDialog($('#shortcuts')));
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
  const actions = {
    n: () => openEditor(null),
    '/': () => $('#search').focus(),
    b: () => setView(view === 'board' ? 'table' : 'board'),
    '?': () => openDialog($('#shortcuts'), $('#shortcuts-close')),
  };
  const run = actions[e.key];
  if (run) {
    e.preventDefault();
    run();
  }
});

// ---------- import / export ----------
function download(text, name, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

$('#export').addEventListener('click', () => download(toCsv(store.apps, { scoreOf: (a) => ghostOf(a).score }), `jobtrail-${today()}.csv`, 'text/csv'));
$('#ics').addEventListener('click', () => download(interviewsIcs(upcomingInterviews(store.apps, today())), 'jobtrail-interviews.ics', 'text/calendar'));
$('#backup-nudge').addEventListener('click', (e) => {
  if (e.target.id === 'backup-now') $('#backup').click();
});
$('#backup').addEventListener('click', () => {
  prefs.lastBackupOn = today();
  savePrefs();
  renderBackupNudge();
});
$('#backup').addEventListener('click', () => download(toBackup(store.apps, new Date(), store.settings), `jobtrail-backup-${today()}.json`, 'application/json'));

$('#import-btn').addEventListener('click', () => $('#import').click());
$('#welcome').addEventListener('click', (e) => {
  const what = e.target.dataset.welcome;
  if (what === 'add') openEditor(null);
  if (what === 'import') $('#import').click();
});
$('#import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const plural = (n) => `${n} application${n === 1 ? '' : 's'}`;
  try {
    const text = await file.text();
    if (/\.json$/i.test(file.name) || /^\s*[[{]/.test(text)) {
      const { apps, added, updated } = mergeById(store.apps, fromBackup(text));
      const settings = settingsFromBackup(text);
      if (settings) store.updateSettings(settings);
      store.replaceAll(apps);
      toast(`Restored ${plural(added)}${updated ? `, updated ${updated}` : ''}.`);
    } else {
      const { fresh, skipped } = withoutDuplicates(store.apps, fromCsv(text, uid));
      if (fresh.length) store.addMany(fresh);
      toast(`Imported ${plural(fresh.length)}${skipped ? ` (skipped ${skipped} already in your list)` : ''}.`);
    }
  } catch (err) {
    toast(err.message, { tone: 'error' });
  }
  e.target.value = '';
});

// ---------- demo data ----------
if (DEMO) {
  $('#demo-banner').hidden = false;
  // Fresh sample every visit, so the dates stay realistic.
  store.replaceAll([]);
}
if (DEMO && !store.apps.length) {
  const ago = (n) => addDays(today(), -n);
  store.replaceAll([
    { id: uid(), company: 'Northwind', role: 'Backend Engineer', status: 'interviewing', source: 'Referral', appliedOn: ago(21), respondedOn: ago(16), lastContactOn: ago(6), nextInterview: `${ago(-1)}T15:00`, interviewNote: 'System design with Priya', contactName: 'Priya Shah', followUps: [], ghost: { postedOn: ago(3), salaryListed: true, hiringManagerNamed: true } },
    { id: uid(), company: 'Globex', role: 'Platform Engineer', status: 'applied', source: 'LinkedIn', appliedOn: ago(9), followUps: [], ghost: { postedOn: ago(12), salaryListed: true } },
    { id: uid(), company: 'Initech', role: 'Software Engineer II', status: 'applied', source: 'LinkedIn', appliedOn: ago(40), followUps: [ago(31), ago(18)], ghost: { postedOn: ago(70), repostCount: 3, salaryListed: false, applicants: 900, description: 'Join our talent community! We are always hiring passionate rockstar engineers for a fast-paced environment.' } },
    { id: uid(), company: 'Umbrella', role: 'Full Stack Developer', status: 'rejected', source: 'Company site', appliedOn: ago(30), respondedOn: ago(23), followUps: [] },
    { id: uid(), company: 'Hooli', role: 'SRE', status: 'saved', savedOn: ago(8), followUps: [], ghost: { postedOn: ago(45), salaryListed: false, recentLayoffs: true } },
  ]);
}

if (prefs.view === 'board') setView('board');
if (new URLSearchParams(location.search).has('add')) openEditor(null);
// If something unexpected breaks, say so once and make sure the data can be saved out.
let crashed = false;
function onCrash(err) {
  console.error(err);
  if (crashed) return;
  crashed = true;
  toast('Something went wrong in jobtrail. Your data is still saved, but download a backup to be safe, then reload.', {
    tone: 'error',
    timeout: 0,
    action: { label: 'Download backup', run: () => $('#backup').click() },
  });
}
window.addEventListener('error', (e) => onCrash(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => onCrash(e.reason));

// Offline support. Skipped on file:// and in browsers without service workers.
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  // A new version took over (not the very first install): offer a reload to use it.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('jobtrail was updated.', { timeout: 0, action: { label: 'Reload', run: () => location.reload() } });
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

render();
