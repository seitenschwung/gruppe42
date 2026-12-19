'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');
const { createInhalte } = require('./inhalte');
const { createEntwuerfe } = require('./entwuerfe');
const { createOauth } = require('./oauth');
const { createSitzung } = require('./editor-sitzung');
const { createEditorApi } = require('./editor-api');
const { createMcp } = require('./mcp');

const FIXTURE = path.join(__dirname, '..', 'site', 'lib', '__fixtures__');
const ORIGIN = 'https://editor.gruppe42.test';
const ENV = { EDITOR_ORIGIN: ORIGIN, EDITOR_RP_ID: 'editor.gruppe42.test' };
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const ID = 'antreiber-test';
const PFAD = 'questions[0].text';

function anfrage(base, methode, pfad, { json, roh, headers = {} } = {}) {
  const body = roh !== undefined ? roh : json !== undefined ? JSON.stringify(json) : undefined;
  const h = { ...headers };
  if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const u = new URL(base + pfad);
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: methode, headers: h }, (res) => {
      const teile = [];
      res.on('data', (c) => teile.push(c));
      res.on('end', () => {
        const text = Buffer.concat(teile).toString('utf8');
        let j = null;
        try { j = JSON.parse(text); } catch { /* kein JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, json: j, text });
      });
    });
    r.on('error', reject);
    r.end(body);
  });
}

async function umgebung({ env = ENV, meldung } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-'));
  const basisDir = path.join(wurzel, 'basis');
  fs.cpSync(FIXTURE, basisDir, { recursive: true });
  const dataDir = path.join(wurzel, 'editor');
  let zeit = Date.UTC(2026, 11, 19, 10, 0, 0);
  const jetzt = () => zeit;
  const inhalte = createInhalte({ basisDir, dataDir, jetzt: () => new Date(zeit) });
  const entwuerfe = createEntwuerfe({ dataDir, inhalte, jetzt: () => new Date(zeit) });
  const oauth = createOauth({ env, dataDir, jetzt });
  const lines = [];
  const meldungen = [];
  const e = meldung ? { ...env, EDITOR_MELDUNG_URL: meldung } : env;
  const fetchMock = async (url, init) => { meldungen.push({ url, body: init.body }); return { ok: true }; };
  const mcp = createMcp({ env: e, inhalte, entwuerfe, oauth, log: (l) => lines.push(l), jetzt, fetch: fetchMock });
  const sitzung = createSitzung({ env, dataDir });
  const editorApi = createEditorApi({ env, inhalte, sitzung, entwuerfe, oauth });
  const server = createServer({ root: wurzel, version: 't', log: () => {}, api: { routes: { ...oauth.routes, ...mcp.routes, ...sitzung.routes, ...editorApi.routes } } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const s = {
    base, inhalte, entwuerfe, oauth, lines, meldungen, dataDir,
    vor: (ms) => { zeit += ms; },
    stop: () => new Promise((r) => server.close(r)),
    // Voller OAuth-Ablauf -> Access-Token für einen neuen Client.
    token: async (name = 'Claude') => {
      const c = (await anfrage(base, 'POST', '/oauth/register', { json: { client_name: name, redirect_uris: [REDIRECT] } })).json;
      const verifier = crypto.randomBytes(32).toString('base64url');
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      const q = new URLSearchParams({ response_type: 'code', client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256' });
      const a = await anfrage(base, 'GET', '/oauth/authorize?' + q);
      const id = new URL(a.headers.location).hash.replace('#freigabe=', '');
      const code = new URL(oauth.freigabeEntscheiden(id, true).redirect).searchParams.get('code');
      const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: c.client_id, code_verifier: verifier }).toString();
      const t = await anfrage(base, 'POST', '/oauth/token', { roh: form, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      return { clientId: c.client_id, access: t.json.access_token };
    },
  };
  s.rpc = (tok, methode, params, extra = {}) => anfrage(base, 'POST', '/mcp', {
    json: { jsonrpc: '2.0', id: ++n, method: methode, params }, headers: { Authorization: 'Bearer ' + tok.access, ...(extra.headers || {}) },
  });
  s.tool = async (tok, name, args) => {
    const r = await s.rpc(tok, 'tools/call', { name, arguments: args || {} });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.jsonrpc, '2.0');
    return r.json.result;
  };
  return s;
}
const mit = (fn, opt) => async () => { const s = await umgebung(opt); try { await fn(s); } finally { await s.stop(); } };
const text = (res) => res.content.map((c) => c.text).join('\n');
const frage0 = (s) => s.inhalte.wirksam(ID).daten.questions[0].text;

test('ohne Token 401 mit WWW-Authenticate; Editor-Cookie hilft nicht; GET 405', mit(async (s) => {
  const r = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  assert.equal(r.status, 401);
  assert.match(r.headers['www-authenticate'], /^Bearer resource_metadata="https:\/\/editor\.gruppe42\.test\/\.well-known\/oauth-protected-resource"/);
  const cookie = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'ping' }, headers: { Cookie: 'g42_sitzung=' + 'a'.repeat(43) } });
  assert.equal(cookie.status, 401);
  const falsch = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'ping' }, headers: { Authorization: 'Bearer falsch' } });
  assert.equal(falsch.status, 401);
  assert.equal((await anfrage(s.base, 'GET', '/mcp')).status, 405);
}));

test('MCP-Token öffnet keine Editor-API', mit(async (s) => {
  const tok = await s.token();
  for (const p of ['/api/editor/stand', '/api/editor/entwuerfe']) {
    const r = await anfrage(s.base, 'GET', p, { headers: { Authorization: 'Bearer ' + tok.access, 'X-G42-Editor': '1' } });
    assert.equal(r.status, 401, p);
  }
  const ue = await anfrage(s.base, 'POST', '/api/editor/entwurf-uebernehmen', { json: { id: 'x' }, headers: { Authorization: 'Bearer ' + tok.access, 'X-G42-Editor': '1', Origin: ORIGIN } });
  assert.equal(ue.status, 401);
}));

test('initialize, initialized (202), ping, tools/list: genau sechs Tools, kein Veröffentlichen', mit(async (s) => {
  const tok = await s.token();
  const i = await s.rpc(tok, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } });
  assert.equal(i.json.result.protocolVersion, '2025-06-18');
  assert.ok(i.json.result.capabilities.tools);
  assert.equal(typeof i.json.result.instructions, 'string');
  const alt = await s.rpc(tok, 'initialize', { protocolVersion: '1999-01-01' });
  assert.equal(alt.json.result.protocolVersion, '2025-06-18');
  const n = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', method: 'notifications/initialized' }, headers: { Authorization: 'Bearer ' + tok.access } });
  assert.equal(n.status, 202);
  assert.deepEqual((await s.rpc(tok, 'ping')).json.result, {});
  const l = (await s.rpc(tok, 'tools/list')).json.result.tools;
  assert.deepEqual(l.map((t) => t.name).sort(), ['entwuerfe_auflisten', 'entwurf_anlegen', 'regeln_lesen', 'text_lesen', 'tests_auflisten', 'verlauf'].sort());
  for (const t of l) { assert.equal(typeof t.description, 'string'); assert.equal(t.inputSchema.type, 'object'); }
}));

test('lesende Tools: tests_auflisten, regeln_lesen, text_lesen (Liste, einzeln, nicht änderbar), verlauf', mit(async (s) => {
  const tok = await s.token();
  assert.ok(JSON.parse(text(await s.tool(tok, 'tests_auflisten'))).some((t) => t.id === ID));
  assert.match(text(await s.tool(tok, 'regeln_lesen')), /Entwurf/);
  const liste = JSON.parse(text(await s.tool(tok, 'text_lesen', { testId: ID })));
  assert.deepEqual(liste.find((f) => f.pfad === PFAD), { datei: 'test', pfad: PFAD, text: frage0(s) });
  assert.equal(liste.some((f) => f.pfad === 'sichtbar'), false);
  assert.equal(text(await s.tool(tok, 'text_lesen', { testId: ID, datei: 'test', pfad: PFAD })), frage0(s));
  const nein = await s.tool(tok, 'text_lesen', { testId: ID, datei: 'test', pfad: 'id' });
  assert.equal(nein.isError, true);
  assert.equal((await s.tool(tok, 'text_lesen', { testId: 'gibt-es-nicht' })).isError, true);
  s.inhalte.speichere(ID, [{ datei: 'test', pfad: PFAD, alt: frage0(s), neu: 'Geändert' }], 'Ingrid');
  const v = JSON.parse(text(await s.tool(tok, 'verlauf', { testId: ID })));
  assert.equal(v[0].wer, 'Ingrid');
  assert.deepEqual(v[0].felder, [PFAD]);
  assert.equal(JSON.stringify(v).includes('Geändert'), false);
}));

test('entwurf_anlegen legt einen Entwurf an und ändert nichts live; Client-Name aus der Registrierung', mit(async (s) => {
  const tok = await s.token('Claude');
  const vorher = frage0(s);
  const r = await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'Kürzer' }], begruendung: 'klarer' });
  assert.equal(r.isError, undefined);
  assert.match(text(r), /noch nicht live/);
  assert.equal(frage0(s), vorher);
  const e = s.entwuerfe.liste();
  assert.equal(e.length, 1);
  assert.deepEqual(e[0].client, { id: tok.clientId, name: 'Claude' });
  assert.equal(e[0].begruendung, 'klarer');
}));

test('entwurf_anlegen: HTML, Link, sichtbar und falsche Form werden abgelehnt, kein Entwurf', mit(async (s) => {
  const tok = await s.token();
  const faelle = [
    [{ datei: 'test', pfad: PFAD, neu: 'Mit <b>HTML</b>' }],
    [{ datei: 'eintrag', pfad: 'sichtbar', neu: 'nein' }],
    [{ datei: 'test', pfad: 'id', neu: 'x' }],
  ];
  for (const aenderungen of faelle) {
    const r = await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen });
    assert.equal(r.isError, true, JSON.stringify(aenderungen));
    assert.ok(text(r).length > 0);
  }
  for (const args of [{}, { testId: ID }, { testId: ID, aenderungen: 'x' }, { testId: 5, aenderungen: [] }, { testId: ID, aenderungen: [null] }]) {
    const r = await s.tool(tok, 'entwurf_anlegen', args);
    assert.equal(r.isError, true, JSON.stringify(args));
  }
  assert.equal(s.entwuerfe.liste().length, 0);
}));

test('Rate-Limit: der 21. Entwurf in einer Stunde wird abgelehnt', mit(async (s) => {
  const tok = await s.token();
  for (let i = 0; i < 20; i++) {
    const r = await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'Variante ' + i }] });
    assert.equal(r.isError, undefined);
    s.entwuerfe.verwerfen(s.entwuerfe.liste()[0].id);
  }
  const r = await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'zu viel' }] });
  assert.equal(r.isError, true);
  assert.match(text(r), /zu viele/i);
}));

test('entwuerfe_auflisten zeigt nur die eigenen offenen Entwürfe', mit(async (s) => {
  const a = await s.token('A');
  const b = await s.token('B');
  await s.tool(a, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'von A' }] });
  await s.tool(b, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'von B' }] });
  const liste = JSON.parse(text(await s.tool(a, 'entwuerfe_auflisten')));
  assert.equal(liste.length, 1);
  assert.equal(liste[0].aenderungen[0].neu, 'von A');
}));

test('Protokollfehler: kaputtes JSON -32700, Batch -32600, unbekannte Methode -32601, unbekanntes Tool, zu groß 413, falscher Typ 415', mit(async (s) => {
  const tok = await s.token();
  const h = { Authorization: 'Bearer ' + tok.access };
  const kaputt = await anfrage(s.base, 'POST', '/mcp', { roh: '{kaputt', headers: h });
  assert.equal(kaputt.status, 400);
  assert.equal(kaputt.json.error.code, -32700);
  const batch = await anfrage(s.base, 'POST', '/mcp', { json: [{ jsonrpc: '2.0', id: 1, method: 'ping' }], headers: h });
  assert.equal(batch.status, 400);
  assert.equal(batch.json.error.code, -32600);
  const ohneMethode = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', id: 1 }, headers: h });
  assert.equal(ohneMethode.json.error.code, -32600);
  const unbekannt = await s.rpc(tok, 'gibt/es/nicht');
  assert.equal(unbekannt.json.error.code, -32601);
  const tool = await s.rpc(tok, 'tools/call', { name: 'veroeffentlichen', arguments: {} });
  assert.equal(tool.json.error.code, -32602);
  const gross = await anfrage(s.base, 'POST', '/mcp', { roh: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { x: 'a'.repeat(300 * 1024) } }), headers: h });
  assert.equal(gross.status, 413);
  const typ = await anfrage(s.base, 'POST', '/mcp', { roh: 'x', headers: { ...h, 'Content-Type': 'text/plain' } });
  assert.equal(typ.status, 415);
}));

test('ohne Konfiguration 503', mit(async (s) => {
  const r = await anfrage(s.base, 'POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'ping' }, headers: { Authorization: 'Bearer x' } });
  assert.equal(r.status, 503);
}, { env: {} }));

test('Logzeilen: Client, Tool, Ergebnis, aber keine Texte oder Tokens', mit(async (s) => {
  const tok = await s.token();
  await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'Streng geheimer Text' }], begruendung: 'Auch geheim' });
  await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'Mit <b>HTML</b> geheim' }] });
  const alle = s.lines.join('\n');
  assert.match(alle, new RegExp('client=' + tok.clientId));
  assert.match(alle, /tool=entwurf_anlegen/);
  assert.match(alle, /ok/);
  assert.match(alle, /ungueltig/);
  assert.equal(/geheim|HTML/.test(alle), false);
  assert.equal(alle.includes(tok.access), false);
}));

test('Meldung bei neuem Entwurf: ohne Text, nur Hinweis', mit(async (s) => {
  const tok = await s.token();
  await s.tool(tok, 'entwurf_anlegen', { testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'Textinhalt' }], begruendung: 'Grund' });
  assert.equal(s.meldungen.length, 1);
  assert.equal(s.meldungen[0].url, 'https://ntfy.example/g42');
  const b = JSON.parse(s.meldungen[0].body);
  assert.match(b.text, /Vorschlag/);
  assert.equal(/Textinhalt|Grund/.test(s.meldungen[0].body), false);
}, { meldung: 'https://ntfy.example/g42' }));
