'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, 'editor-zugriffe.js');
const lauf = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, EDITOR_DATA_DIR: dir } });

function dataDir(clients = [], entwuerfe = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zugriffe-'));
  fs.writeFileSync(path.join(dir, 'oauth.json'), JSON.stringify({ version: 1, clients: clients.map((id) => ({ id, name: 'Claude ' + id.slice(0, 2), redirectUris: ['https://claude.ai/cb'], erstellt: '2026-12-19T10:00:00.000Z' })), refresh: [] }));
  fs.writeFileSync(path.join(dir, 'entwuerfe.json'), JSON.stringify({ version: 1, entwuerfe: entwuerfe.map(([id, clientId, status]) => ({ id, testId: 't', aenderungen: [], begruendung: '', client: { id: clientId, name: 'x' }, erstellt: '2026-12-19T10:00:00.000Z', status })) }));
  return dir;
}

test('--liste: ohne Zugriffe "(keine)"; mit Zugriffen ID-Anfang, Name und offene Entwürfe', () => {
  const leer = lauf(fs.mkdtempSync(path.join(os.tmpdir(), 'zugriffe-')), '--liste');
  assert.equal(leer.status, 0, leer.stderr);
  assert.match(leer.stdout, /\(keine\)/);
  const dir = dataDir(['aaaa1111bbbb2222'], [['e1', 'aaaa1111bbbb2222', 'offen'], ['e2', 'aaaa1111bbbb2222', 'verworfen']]);
  const r = lauf(dir, '--liste');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /aaaa1111\s+Claude aa/);
  assert.match(r.stdout, /1 offene/);
  assert.equal(r.stdout.includes('aaaa1111bbbb2222'), false, 'nur der ID-Anfang');
});

test('--entfernen <Anfang>: entfernt Client und dessen offene Entwürfe, andere bleiben', () => {
  const dir = dataDir(['aaaa1111bbbb2222', 'cccc3333dddd4444'], [['e1', 'aaaa1111bbbb2222', 'offen'], ['e2', 'cccc3333dddd4444', 'offen']]);
  const r = lauf(dir, '--entfernen', 'aaaa');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /entfernt/);
  const o = JSON.parse(fs.readFileSync(path.join(dir, 'oauth.json'), 'utf8'));
  assert.deepEqual(o.clients.map((c) => c.id), ['cccc3333dddd4444']);
  const e = JSON.parse(fs.readFileSync(path.join(dir, 'entwuerfe.json'), 'utf8'));
  assert.deepEqual(e.entwuerfe.map((x) => x.id), ['e2']);
});

test('--entfernen: unbekannter oder mehrdeutiger Anfang und falscher Aufruf -> Fehler, nichts geändert', () => {
  const dir = dataDir(['aaaa1111bbbb2222', 'aaaa9999bbbb2222']);
  const vorher = fs.readFileSync(path.join(dir, 'oauth.json'), 'utf8');
  assert.equal(lauf(dir, '--entfernen', 'zzzz').status, 1);
  const mehr = lauf(dir, '--entfernen', 'aaaa');
  assert.equal(mehr.status, 1);
  assert.match(mehr.stderr, /mehrdeutig/);
  assert.equal(lauf(dir, '--entfernen').status, 1);
  assert.equal(lauf(dir).status, 1);
  assert.equal(lauf(dir, '--unbekannt').status, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'oauth.json'), 'utf8'), vorher);
});
