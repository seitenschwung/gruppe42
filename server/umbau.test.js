'use strict';
// Construction page at /, the real site under /entwurf/ (option umbau of createServer).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'umbau-'));
const root = path.join(tmp, 'html');
const umbau = path.join(tmp, 'umbau');
const write = (dir, files) => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
};
write(root, { 'index.html': 'site', 'shop.html': 'shop', 'js/a.js': 'a', 'sub/index.html': 'sub', 'editor/index.html': 'ed', 'robots.txt': 'site robots' });
write(umbau, { 'index.html': 'umbau', 'robots.txt': 'umbau robots' });
write(tmp, { 'secret.txt': 'secret' });

const seiten = { seite: (p) => (p === '/live.html' ? { html: 'live', etag: '"1"' } : null) };
const api = { routes: { '/api/x': { method: 'GET', handler: (req, res, send) => send(res, 200, {}, 'api') } } };
const server = createServer({ root, umbau, version: 'v', seiten, api });
let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => server.close());
const get = async (p) => {
  const r = await fetch(base + p, { redirect: 'manual' });
  return { status: r.status, text: await r.text(), h: r.headers };
};

test('the construction page answers at the root and may be indexed', async () => {
  const r = await get('/');
  assert.strictEqual(r.text, 'umbau');
  assert.strictEqual(r.h.get('x-robots-tag'), null);
  assert.strictEqual((await get('/index.html')).text, 'umbau');
  assert.strictEqual((await get('/robots.txt')).text, 'umbau robots');
});

test('the real site lives under /entwurf/ and is not indexed', async () => {
  const redirect = await get('/entwurf?a=1');
  assert.strictEqual(redirect.status, 301);
  assert.strictEqual(redirect.h.get('location'), '/entwurf/?a=1');
  for (const [p, text] of [['/entwurf/', 'site'], ['/entwurf/shop.html', 'shop'], ['/entwurf/js/a.js', 'a'], ['/entwurf/sub/', 'sub'], ['/entwurf/live.html', 'live']]) {
    const r = await get(p);
    assert.strictEqual(r.text, text, p);
    assert.strictEqual(r.h.get('x-robots-tag'), 'noindex', p);
    assert.strictEqual(r.h.get('x-frame-options'), 'SAMEORIGIN', p);
  }
  assert.strictEqual((await get('/entwurf/sub')).h.get('location'), '/entwurf/sub/');
  assert.strictEqual((await get('/entwurf/nope.html')).status, 404);
});

test('old page addresses redirect temporarily and keep the query', async () => {
  const r = await get('/shop.html?status=erfolg');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.h.get('location'), '/entwurf/shop.html?status=erfolg');
  assert.strictEqual((await get('/nope.html')).status, 404);
});

test('editor, api and assets stay at the root', async () => {
  const ed = await get('/editor/');
  assert.strictEqual(ed.text, 'ed');
  assert.match(ed.h.get('content-security-policy'), /default-src 'self'/);
  assert.strictEqual((await get('/entwurf/editor/')).h.get('location'), '/editor/');
  assert.strictEqual((await get('/api/x')).text, 'api');
  assert.strictEqual((await get('/js/a.js')).text, 'a');
  assert.strictEqual((await get('/healthz')).text, 'ok\n');
});

test('no path traversal out of either folder', async () => {
  for (const p of ['/entwurf/..%2f..%2fsecret.txt', '/..%2fsecret.txt', '/entwurf/%2e%2e/%2e%2e/secret.txt']) {
    assert.strictEqual((await get(p)).status, 404, p);
  }
});
