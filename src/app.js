import { ghostScore } from './ghost.js';
import { STATUSES, CLOSED, agenda, stats } from './followup.js';
import { toCsv, fromCsv } from './io.js';

const KEY = 'jobtrail.apps';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => new Date().toISOString().slice(0, 10);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—');

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}
let apps = load();
let editing = null;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(apps));
  } catch {
    /* storage unavailable: keep working in memory */
  }
  render();
}

const ghostOf = (a) => ghostScore({ ...a.ghost, description: a.ghost?.description });

function render() {
  renderStats();
  renderAgenda();
  renderTable();
}

function renderStats() {
  const s = stats(apps);
  const cells = [
    [s.sent, 'applications sent'],
    [s.thisWeek, 'in the last 7 days'],
    [pct(s.responseRate), 'got a response'],
    [pct(s.interviewRate), 'reached interview'],
    [pct(s.ghostRate), 'ghosted you'],
    [s.medianDaysToResponse == null ? '—' : `${s.medianDaysToResponse}d`, 'median time to reply'],
  ];
  $('#stats').innerHTML = cells.map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${l}</span></div>`).join('');
}

function renderAgenda() {
  const items = agenda(apps);
  if (!items.length) {
    $('#agenda').innerHTML = `<li class="empty">${apps.length ? 'Nothing needs you today.' : 'Add your first application to get started.'}</li>`;
    return;
  }
  $('#agenda').innerHTML = items
    .map(({ app, action }) => {
      const email = action.template
        ? `<details><summary>Draft email</summary><pre><b>Subject:</b> ${esc(action.template.subject)}\n\n${esc(action.template.body)}</pre></details>`
        : '';
      const btns =
        action.kind === 'follow-up'
          ? `${action.template ? `<button class="small" data-copy="${app.id}">Copy email</button>` : ''}<button class="small" data-followed="${app.id}">I followed up</button>`
          : action.kind === 'close'
            ? `<button class="small" data-status="${app.id}:ghosted">Mark ghosted</button>`
            : `<button class="small" data-status="${app.id}:applied">Mark applied</button><button class="small" data-status="${app.id}:withdrawn">Archive</button>`;
      return `<li class="u${action.urgency}">
        <div class="who">${esc(app.role)} <span class="co">· ${esc(app.company)}</span></div>
        <div class="what">${esc(action.text)}</div>
        <div class="btns">${btns}</div>${email}</li>`;
    })
    .join('');
}

function renderTable() {
  const f = $('#filter').value;
  const rows = apps
    .filter((a) => f === 'all' || (f === 'closed') === CLOSED.has(a.status))
    .sort((a, b) => (b.appliedOn || b.savedOn || '').localeCompare(a.appliedOn || a.savedOn || ''));
  if (!rows.length) {
    $('#apps').innerHTML = `<tr><td colspan="5" class="empty">No ${f === 'all' ? '' : f + ' '}applications.</td></tr>`;
    return;
  }
  $('#apps').innerHTML = rows
    .map((a) => {
      const g = ghostOf(a);
      const title = a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.role)}</a>` : esc(a.role);
      return `<tr>
        <td>${title}<div class="co">${esc(a.company)}${a.source ? ' · ' + esc(a.source) : ''}</div></td>
        <td><select data-row-status="${a.id}" aria-label="Status">${STATUSES.map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
        <td>${fmt(a.appliedOn)}</td>
        <td><span class="pill ${g.level}" title="${esc(g.reasons.map((r) => r.text).join('\n'))}">${g.level} · ${g.score}</span></td>
        <td><button class="small" data-edit="${a.id}">Edit</button> <button class="small" data-del="${a.id}" aria-label="Delete">✕</button></td>
      </tr>`;
    })
    .join('');
}

// ---------- editor ----------
const form = $('#form');
form.elements.status.innerHTML = STATUSES.map((s) => `<option>${s}</option>`).join('');

function openEditor(app) {
  editing = app?.id || null;
  $('#form-title').textContent = app ? 'Edit application' : 'Add application';
  form.reset();
  const a = app || { status: 'applied', appliedOn: today() };
  for (const k of ['company', 'role', 'url', 'source', 'status', 'appliedOn', 'lastContactOn', 'contactName', 'notes']) {
    form.elements[k].value = a[k] || '';
  }
  const g = a.ghost || {};
  for (const k of ['postedDaysAgo', 'repostCount', 'applicants', 'description']) form.elements[k].value = g[k] ?? '';
  form.elements.salaryListed.value = g.salaryListed === true ? 'yes' : g.salaryListed === false ? 'no' : '';
  form.elements.companyCareersPage.value = g.companyCareersPage || 'unknown';
  form.elements.recentLayoffs.checked = !!g.recentLayoffs;
  form.elements.hiringManagerNamed.checked = !!g.hiringManagerNamed;
  updateGhostPreview();
  const dlg = $('#editor');
  if (dlg.showModal) dlg.showModal();
  else dlg.setAttribute('open', '');
}

function closeEditor() {
  const dlg = $('#editor');
  if (dlg.close) dlg.close();
  else dlg.removeAttribute('open');
}

function ghostFromForm() {
  const e = form.elements;
  const n = (v) => (v === '' ? null : Number(v));
  return {
    postedDaysAgo: n(e.postedDaysAgo.value),
    repostCount: n(e.repostCount.value),
    applicants: n(e.applicants.value),
    salaryListed: e.salaryListed.value === '' ? undefined : e.salaryListed.value === 'yes',
    companyCareersPage: e.companyCareersPage.value,
    recentLayoffs: e.recentLayoffs.checked,
    hiringManagerNamed: e.hiringManagerNamed.checked,
    description: e.description.value,
  };
}

function updateGhostPreview() {
  const g = ghostScore(ghostFromForm());
  const pill = $('#ghost-live');
  pill.className = `pill ${g.level}`;
  pill.textContent = `${g.level} risk · ${g.score}`;
  $('#ghost-reasons').innerHTML = g.reasons.map((r) => `<li>${esc(r.text)}</li>`).join('');
}

form.addEventListener('input', (e) => {
  if (e.target.closest('fieldset')) updateGhostPreview();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const el = form.elements;
  const data = {};
  for (const k of ['company', 'role', 'url', 'source', 'status', 'appliedOn', 'lastContactOn', 'contactName', 'notes']) data[k] = el[k].value.trim();
  data.ghost = ghostFromForm();
  if (editing) {
    const a = apps.find((x) => x.id === editing);
    const { status, ...rest } = data;
    Object.assign(a, rest);
    if (status !== a.status) setStatus(a, status);
  } else {
    apps.push({ id: uid(), followUps: [], savedOn: today(), ...data });
  }
  closeEditor();
  save();
});

$('#cancel').addEventListener('click', closeEditor);
$('#add').addEventListener('click', () => openEditor(null));
$('#filter').addEventListener('change', renderTable);

// ---------- row + agenda actions ----------
function setStatus(app, status) {
  if (!app.respondedOn && ['screening', 'interviewing', 'offer', 'rejected'].includes(status)) app.respondedOn = today();
  if (status === 'applied' && !app.appliedOn) app.appliedOn = today();
  app.status = status;
}

document.addEventListener('click', async (e) => {
  const t = e.target;
  const find = (id) => apps.find((a) => a.id === id);
  if (t.dataset.edit) openEditor(find(t.dataset.edit));
  else if (t.dataset.del) {
    const a = find(t.dataset.del);
    if (confirm(`Delete ${a.role} at ${a.company}?`)) {
      apps = apps.filter((x) => x !== a);
      save();
    }
  } else if (t.dataset.followed) {
    const a = find(t.dataset.followed);
    a.followUps = [...(a.followUps || []), today()];
    save();
  } else if (t.dataset.status) {
    const [id, status] = t.dataset.status.split(':');
    setStatus(find(id), status);
    save();
  } else if (t.dataset.copy) {
    const item = agenda(apps).find((x) => x.app.id === t.dataset.copy);
    const tpl = item?.action.template;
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
  setStatus(apps.find((a) => a.id === id), e.target.value);
  save();
});

// ---------- import / export ----------
$('#export').addEventListener('click', () => {
  const blob = new Blob([toCsv(apps)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `jobtrail-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const imported = fromCsv(await file.text(), uid);
    apps = [...apps, ...imported];
    save();
    alert(`Imported ${imported.length} application${imported.length === 1 ? '' : 's'}.`);
  } catch (err) {
    alert(err.message);
  }
  e.target.value = '';
});

// ---------- demo data ----------
if (new URLSearchParams(location.search).has('demo') && !apps.length) {
  const ago = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  apps = [
    { id: uid(), company: 'Northwind', role: 'Backend Engineer', status: 'interviewing', source: 'Referral', appliedOn: ago(21), respondedOn: ago(16), lastContactOn: ago(6), contactName: 'Priya Shah', followUps: [], ghost: { postedDaysAgo: 3, salaryListed: true, hiringManagerNamed: true } },
    { id: uid(), company: 'Globex', role: 'Platform Engineer', status: 'applied', source: 'LinkedIn', appliedOn: ago(9), followUps: [], ghost: { postedDaysAgo: 12, salaryListed: true } },
    { id: uid(), company: 'Initech', role: 'Software Engineer II', status: 'applied', source: 'LinkedIn', appliedOn: ago(40), followUps: [ago(31), ago(18)], ghost: { postedDaysAgo: 70, repostCount: 3, salaryListed: false, applicants: 900, description: 'Join our talent community! We are always hiring passionate rockstar engineers for a fast-paced environment.' } },
    { id: uid(), company: 'Umbrella', role: 'Full Stack Developer', status: 'rejected', source: 'Company site', appliedOn: ago(30), respondedOn: ago(23), followUps: [] },
    { id: uid(), company: 'Hooli', role: 'SRE', status: 'saved', savedOn: ago(8), followUps: [], ghost: { postedDaysAgo: 45, salaryListed: false, recentLayoffs: true } },
  ];
  save();
}

render();
