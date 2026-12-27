'use strict';
// New homepage under /version1/ next to the construction page and /entwurf/ (option version1 of createServer).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'version1-'));
const dir = (name, files) => {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(tmp, name, file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, name, file), text);
  }
  return path.join(tmp, name);
};
const root = dir('html', { 'index.html': 'old', 'shop.html': 'old shop' });
const umbau = dir('umbau', { 'index.html': 'umbau' });
const version1 = dir('version1', { 'index.html': 'new', 'shop.html': 'new shop', 'js/a.js': 'a' });
fs.writeFileSync(path.join(tmp, 'secret.txt'), 'secret');

const start = async (t, options) => {
  const server = createServer({ root, version: 'v', ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return async (p) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, { redirect: 'manual' });
    return { status: r.status, text: await r.text(), h: r.headers };
  };
};

test('all three sites answer at their own address', async (t) => {
  const get = await start(t, { umbau, version1 });
  assert.strictEqual((await get('/')).text, 'umbau');
  assert.strictEqual((await get('/entwurf/')).text, 'old');
  for (const [p, text] of [['/version1/', 'new'], ['/version1/shop.html', 'new shop'], ['/version1/js/a.js', 'a']]) {
    const r = await get(p);
    assert.strictEqual(r.text, text, p);
    assert.strictEqual(r.h.get('x-robots-tag'), 'noindex', p);
  }
  assert.strictEqual((await get('/shop.html')).h.get('location'), '/entwurf/shop.html');
});

test('other spellings redirect to /version1/', async (t) => {
  const get = await start(t, { umbau, version1 });
  for (const p of ['/version1', '/Version1', '/Version%201', '/version-1/', '/VERSION_1/']) {
    const r = await get(p);
    assert.strictEqual(r.status, 302, p);
    assert.strictEqual(r.h.get('location'), '/version1/', p);
  }
  assert.strictEqual((await get('/Version%201/shop.html?a=1')).h.get('location'), '/version1/shop.html?a=1');
  assert.strictEqual((await get('/version12/')).status, 404);
});

test('unknown files and path traversal give 404', async (t) => {
  const get = await start(t, { umbau, version1 });
  for (const p of ['/version1/nope.html', '/version1/js', '/version1/..%2fsecret.txt', '/version1/..%2f..%2fsecret.txt']) {
    assert.strictEqual((await get(p)).status, 404, p);
  }
});

test('without the option the address does not exist', async (t) => {
  const get = await start(t, { umbau });
  assert.strictEqual((await get('/version1/')).status, 404);
});
