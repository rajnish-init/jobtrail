import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, safeUrl } from '../src/util.js';

test('esc escapes HTML special characters', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
});

test('safeUrl allows http, https and mailto', () => {
  assert.equal(safeUrl('https://jobs.lever.co/acme/123'), 'https://jobs.lever.co/acme/123');
  assert.equal(safeUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeUrl('mailto:hr@acme.test'), 'mailto:hr@acme.test');
});

test('safeUrl adds https to bare domains', () => {
  assert.equal(safeUrl('acme.com/careers'), 'https://acme.com/careers');
});

test('safeUrl rejects script and data URLs', () => {
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'file:///etc/passwd']) {
    assert.equal(safeUrl(bad), '', bad);
  }
  assert.equal(safeUrl(''), '');
  assert.equal(safeUrl('http://'), '');
});
