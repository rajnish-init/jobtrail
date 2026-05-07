import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../scripts/serve.js';

let server, base;
before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('serves the app with the right content types', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match((await fetch(`${base}/src/app.js`)).headers.get('content-type'), /text\/javascript/);
  assert.equal((await fetch(`${base}/manifest.webmanifest`)).headers.get('content-type'), 'application/manifest+json');
  assert.equal((await fetch(`${base}/nope.js`)).status, 404);
});

test('refuses to serve files outside the project or from .git/node_modules', async () => {
  assert.notEqual((await fetch(`${base}/..%2F..%2Fetc%2Fpasswd`)).status, 200);
  assert.equal((await fetch(`${base}/.git/config`)).status, 403);
  assert.equal((await fetch(`${base}/node_modules/jsdom/package.json`)).status, 403);
});
