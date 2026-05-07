// Boots index.html + src/app.js inside jsdom so UI flows can be tested in Node.
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GLOBALS = ['window', 'document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'HTMLElement', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'Node'];
let boots = 0;

/**
 * opts: { url, storage: { key: value } }
 * returns { window, document, $, $$, click, setValue, downloads, alerts, text }
 */
export async function boot(opts = {}) {
  const html = readFileSync(ROOT + 'index.html', 'utf8').replace(/<script[^>]*src="src\/app.js"[^>]*><\/script>/, '');
  const dom = new JSDOM(html, { url: opts.url || 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  if (opts.beforeScripts) opts.beforeScripts(w);
  for (const [k, v] of Object.entries(opts.storage || {})) w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (!w.CSS) w.CSS = { escape: (s) => String(s).replace(/[^\w-]/g, (c) => `\\${c}`) };
  globalThis.CSS = w.CSS;
  for (const k of GLOBALS) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });

  const alerts = [];
  const downloads = [];
  w.alert = globalThis.alert = (m) => alerts.push(m);
  w.confirm = globalThis.confirm = () => true;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    downloads.push({ name: this.download, href: this.href });
  };
  globalThis.URL.createObjectURL = (blob) => {
    downloads.push({ blob });
    return 'blob:test';
  };
  globalThis.URL.revokeObjectURL = () => {};

  await import(`${ROOT}src/app.js?boot=${++boots}`);

  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => [...w.document.querySelectorAll(s)];
  const text = (el) => (typeof el === 'string' ? $(el) : el).textContent.replace(/\s+/g, ' ').trim();
  const click = (el) => (typeof el === 'string' ? $(el) : el).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const setValue = (el, value, type = 'input') => {
    el = typeof el === 'string' ? $(el) : el;
    if (el.type === 'checkbox') el.checked = value;
    else el.value = value;
    el.dispatchEvent(new w.Event(type, { bubbles: true }));
  };
  const lastDownload = async () => {
    const b = downloads.filter((d) => d.blob).pop();
    return b ? b.blob.text() : null;
  };
  const stored = (key = /[?&]demo/.test(opts.url || '') ? 'jobtrail.demo' : 'jobtrail.apps') => {
    const v = JSON.parse(w.localStorage.getItem(key));
    return Array.isArray(v) ? v : v?.apps;
  };
  /** Simulate choosing a file in an <input type=file>. */
  const chooseFile = async (selector, name, content) => {
    const input = $(selector);
    const file = new w.File([content], name);
    file.text = async () => content; // jsdom's File lacks text()
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
  };
  /** Text of the items due today (not the empty-state message). */
  const dueText = () => $$('#agenda > li:not(.empty)').map((l) => l.textContent).join(' ');
  const toasts = () => $$('#toasts .toast span').map((e) => e.textContent);
  return { window: w, document: w.document, $, $$, text, click, setValue, downloads, lastDownload, alerts, stored, chooseFile, toasts, dueText };
}

export const daysAgo = (n) => {
  const d = new Date(Date.now() - n * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
