import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { boot } from './helpers/dom.js';

const root = new URL('../', import.meta.url);

test('manifest is valid and its icon exists', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  assert.equal(m.display, 'standalone');
  for (const icon of m.icons) assert.ok(existsSync(new URL(icon.src, root)), icon.src);
  const html = readFileSync(new URL('index.html', root), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
});

test('the "Add application" app shortcut opens the editor', async () => {
  const ui = await boot({ url: 'http://localhost/?add' });
  assert.ok(ui.$('#editor').hasAttribute('open'));
});

test('service worker caches every app file that exists', async () => {
  const { readdirSync } = await import('node:fs');
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const assets = JSON.parse(sw.slice(sw.indexOf('['), sw.indexOf('];') + 1).replace(/'/g, '"').replace(/,\s*\]/, ']'));
  for (const a of assets.filter((x) => x !== './')) assert.ok(existsSync(new URL(a, root)), `${a} is listed but missing`);
  for (const f of readdirSync(new URL('src/', root))) assert.ok(assets.includes(`src/${f}`), `src/${f} is not cached for offline use`);
});

test('page has a strict CSP and no inline scripts or handlers', () => {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
  assert.ok(csp);
  assert.match(csp, /script-src 'self';/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'no inline <script>');
  assert.doesNotMatch(html, /\son[a-z]+="/i, 'no inline event handlers');
});
