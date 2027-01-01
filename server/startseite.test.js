'use strict';
// New homepage live at / (option startseite of createServer): /entwurf/ and /version1/ redirect.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'startseite-'));
const dir = (name, files) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(tmp, name, f)), { recursive: true });
    fs.writeFileSync(path.join(tmp, name, f), text);
  }
  return path.join(tmp, name);
};
const root = dir('html', { 'index.html': 'old', 'impulse.html': 'old page', 'test.html': 'old test', 'js/main.js': 'old js', 'editor/index.html': 'editor' });
const startseite = dir('neu', { 'index.html': 'new', 'test.html': 'new test', 'skript/main.js': 'new js', 'robots.txt': 'robots' });
const umbau = dir('umbau', { 'index.html': 'umbau' });
const seiten = { seite: (p) => (p === '/test.html' ? { html: 'live test', etag: '"1"' } : null) };

const server = createServer({ root, startseite, umbau, version1: umbau, seiten, version: 'v' });
let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const get = async (p) => {
  const r = await fetch(base + p, { redirect: 'manual' });
  return { status: r.status, text: await r.text(), h: r.headers };
};

test('the new homepage answers at the root and may be indexed', async () => {
  for (const [p, text] of [['/', 'new'], ['/test.html', 'new test'], ['/skript/main.js', 'new js'], ['/robots.txt', 'robots']]) {
    const r = await get(p);
    assert.strictEqual(r.status, 200, p);
    assert.strictEqual(r.text, text, p);
    assert.strictEqual(r.h.get('x-robots-tag'), null, p);
  }
});

test('the old site is gone: its pages and /entwurf/ redirect to the new homepage', async () => {
  for (const [p, target] of [['/entwurf', '/'], ['/entwurf/', '/'], ['/entwurf/impulse.html', '/'], ['/entwurf/test.html?a=1', '/test.html?a=1'],
    ['/entwurf/editor/', '/editor/'], ['/entwurf//evil.example', '/'], ['/impulse.html?a=1', '/?a=1']]) {
    const r = await get(p);
    assert.strictEqual(r.status, 302, p);
    assert.strictEqual(r.h.get('location'), target, p);
  }
  assert.strictEqual((await get('/nope.html')).status, 404);
});

test('the editor keeps working: page, old assets, test pages for its preview', async () => {
  assert.strictEqual((await get('/editor/')).text, 'editor');
  assert.strictEqual((await get('/js/main.js')).text, 'old js');
  const live = await get('/editor/seiten/test.html');
  assert.strictEqual(live.text, 'live test');
  assert.match(live.h.get('content-security-policy'), /default-src 'self'/);
  assert.strictEqual((await get('/editor/seiten/impulse.html')).text, 'old page');
  for (const p of ['/editor/seiten/js/main.js', '/editor/seiten/', '/editor/seiten/nope.html']) assert.strictEqual((await get(p)).status, 404, p);
});

test('links to /version1/ keep working', async () => {
  for (const [p, target] of [['/version1/', '/'], ['/version1', '/'], ['/Version%201', '/'], ['/version1/test.html?a=1', '/test.html?a=1']]) {
    const r = await get(p);
    assert.strictEqual(r.status, 302, p);
    assert.strictEqual(r.h.get('location'), target, p);
  }
});

test('/version1/ never redirects to another host', async () => {
  for (const p of ['/version1//evil.example', '/version1/%2fevil.example', '/version1/%5cevil.example', '/version1/%5c%5cevil.example']) {
    const loc = (await get(p)).h.get('location');
    assert.strictEqual(new URL(loc, base).origin, base, `${p} -> ${loc}`);
  }
});

test('addresses of the former PHP website lead to the matching new page', async () => {
  for (const [p, target] of [['/show_content.php?sid=36', '/fuehrungskraefte.html'], ['/show_content.php?hid=23', '/#kontakt'],
    ['/show_content2.php?s2id=69', '/lehrlinge.html'], ['/show_content2.php?s2id=78&fbclid=abc', '/blog-narzissten-im-chefsessel.html'],
    ['/show_content2.php?s2id=74', '/blog.html'], ['/show_content.php?sid=57', '/blog.html'], ['/show_content.php?sid=999', '/'], ['/show_content.php?sid=constructor', '/'],
    ['/modules/dsgvo/dsgvo.php', '/datenschutz.html'], ['/index.php', '/']]) {
    const r = await get(p);
    assert.strictEqual(r.status, 301, p);
    assert.strictEqual(r.h.get('location'), target, p);
  }
});

test('every target of an old address exists on the new homepage', () => {
  const { altesZiel } = require('./alte-links');
  const neu = path.join(__dirname, '..', 'site', 'kunden', 'gruppe42', 'version1');
  for (const [datei, name] of [['show_content.php', 'sid'], ['show_content.php', 'hid'], ['show_content2.php', 's2id']]) {
    for (let id = 1; id < 100; id++) {
      const ziel = altesZiel('/' + datei, new URLSearchParams({ [name]: String(id) })).split('#')[0];
      assert.ok(fs.existsSync(path.join(neu, ziel === '/' ? 'index.html' : ziel)), `${name}=${id} -> ${ziel}`);
    }
  }
});
