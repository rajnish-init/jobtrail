// WCAG AA contrast for the colour tokens, in light and dark themes.
// Reads the tokens straight from style.css so a palette change can't silently regress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function tokens(block) {
  const out = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
  return out;
}

const light = tokens(css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {'))));
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf('}', css.indexOf(':root', darkStart)))) };
const manualStart = css.indexOf(':root[data-theme="dark"]');
const manualDark = { ...light, ...tokens(css.slice(manualStart, css.indexOf('}', manualStart))) };

test('manual dark theme uses the same tokens as the system dark theme', () => {
  assert.deepEqual(manualDark, dark);
});

function lum(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [foreground, background, minimum]
const PAIRS = [
  ['ink', 'bg', 4.5], ['ink', 'card', 4.5], ['muted', 'card', 4.5], ['muted', 'bg', 4.5],
  ['accent-ink', 'accent', 4.5], ['accent', 'card', 3], // accent as text on links/borders
  ['low', 'card', 4.5], ['med', 'card', 4.5], ['high', 'card', 4.5], // risk pill text
];

for (const [name, t] of [['light', light], ['dark', dark]]) {
  test(`${name} theme meets contrast minimums`, () => {
    const fails = PAIRS.filter(([f, b, min]) => ratio(t[f], t[b]) < min).map(([f, b, min]) => `${f} on ${b}: ${ratio(t[f], t[b]).toFixed(2)} < ${min}`);
    assert.deepEqual(fails, []);
  });
}

test('error toast text is readable', () => {
  for (const t of [light, dark]) assert.ok(ratio('#ffffff', t.danger) >= 4.5, `white on ${t.danger}: ${ratio('#ffffff', t.danger).toFixed(2)}`);
});

test('styles keep a visible focus ring and respect reduced motion', () => {
  assert.match(css, /:focus-visible\s*\{\s*outline: 2px solid/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('narrow screens get the stacked card layout', () => {
  const mobile = css.slice(css.indexOf('@media (max-width: 600px)'));
  assert.match(mobile, /#table-view tr \{[^}]*border-radius/);
  assert.match(mobile, /td\[data-label\]::before/);
});

test('print styles hide controls and keep the data', () => {
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /\.actions[^{]*\{ display: none !important; \}/);
  assert.match(print, /#table-view \{ display: block !important; \}/);
});

test('native controls follow the chosen theme', () => {
  const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  assert.match(rootBlock, /color-scheme: light;/);
  const manual = css.slice(css.indexOf(':root[data-theme="dark"]'));
  assert.match(manual.slice(0, manual.indexOf('}')), /color-scheme: dark;/);
});
