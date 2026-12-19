'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');
const { createOauth } = require('./oauth');

const ORIGIN = 'https://editor.gruppe42.test';
const ENV = { EDITOR_ORIGIN: ORIGIN, EDITOR_RP_ID: 'editor.gruppe42.test' };
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const b64 = (b) => Buffer.from(b).toString('base64url');
const pkce = () => {
  const verifier = b64(crypto.randomBytes(32));
  return { verifier, challenge: b64(crypto.createHash('sha256').update(verifier).digest()) };
};

function anfrage(base, methode, pfad, { form, json, headers = {} } = {}) {
  let body;
  const h = { ...headers };
  if (form) { body = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
  if (json) { body = JSON.stringify(json); h['Content-Type'] = 'application/json'; }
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

async function umgebung({ env = ENV } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'oauth-'));
  const dataDir = path.join(wurzel, 'editor');
  let zeit = Date.UTC(2026, 11, 19, 10, 0, 0);
  const jetzt = () => zeit;
  const oauth = createOauth({ env, dataDir, jetzt });
  const lines = [];
  const server = createServer({ root: wurzel, version: 't', log: (l) => lines.push(l), api: { routes: oauth.routes } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const s = {
    base, dataDir, oauth, lines, jetzt,
    vor: (ms) => { zeit += ms; },
    stop: () => new Promise((r) => server.close(r)),
    get: (p, o) => anfrage(base, 'GET', p, o),
    post: (p, o) => anfrage(base, 'POST', p, o),
    neuLaden: () => createOauth({ env, dataDir, jetzt }),
  };
  s.registriere = async (extra = {}) => {
    const r = await s.post('/oauth/register', { json: { client_name: 'Claude', redirect_uris: [REDIRECT], ...extra } });
    assert.equal(r.status, 201, r.text);
    return r.json;
  };
  s.authUrl = (c, p, extra = {}) => '/oauth/authorize?' + new URLSearchParams({
    response_type: 'code', client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: p.challenge,
    code_challenge_method: 'S256', state: 'zustand-1', scope: 'entwuerfe', ...extra,
  });
  // Registrieren -> authorize -> Freigabe im Editor -> Code
  s.codeHolen = async (extra = {}) => {
    const c = await s.registriere();
    const p = pkce();
    const a = await s.get(s.authUrl(c, p, extra));
    assert.equal(a.status, 302, a.text);
    const id = new URL(a.headers.location).hash.replace('#freigabe=', '');
    const f = s.oauth.freigabeEntscheiden(id, true);
    const code = new URL(f.redirect).searchParams.get('code');
    return { c, p, id, code, redirect: f.redirect };
  };
  s.tokenHolen = async (x = {}) => {
    const h = await s.codeHolen();
    const t = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code: h.code, redirect_uri: REDIRECT, client_id: h.c.client_id, code_verifier: h.p.verifier, ...x } });
    return { ...h, t };
  };
  return s;
}
const mit = (fn, opt) => async () => { const s = await umgebung(opt); try { await fn(s); } finally { await s.stop(); } };

test('Metadaten: geschützte Ressource und Autorisierungsserver', mit(async (s) => {
  for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
    const r = await s.get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.json.resource, ORIGIN + '/mcp');
    assert.deepEqual(r.json.authorization_servers, [ORIGIN]);
    assert.deepEqual(r.json.scopes_supported, ['entwuerfe']);
  }
  const m = (await s.get('/.well-known/oauth-authorization-server')).json;
  assert.equal(m.issuer, ORIGIN);
  assert.equal(m.authorization_endpoint, ORIGIN + '/oauth/authorize');
  assert.equal(m.token_endpoint, ORIGIN + '/oauth/token');
  assert.equal(m.registration_endpoint, ORIGIN + '/oauth/register');
  assert.equal(m.revocation_endpoint, ORIGIN + '/oauth/widerrufen');
  assert.deepEqual(m.code_challenge_methods_supported, ['S256']);
  assert.deepEqual(m.response_types_supported, ['code']);
  assert.deepEqual(m.grant_types_supported.sort(), ['authorization_code', 'refresh_token']);
  assert.deepEqual(m.token_endpoint_auth_methods_supported, ['none']);
}));

test('ohne Konfiguration: Metadaten 404, übrige Routen 503', mit(async (s) => {
  assert.equal((await s.get('/.well-known/oauth-authorization-server')).status, 404);
  assert.equal((await s.post('/oauth/register', { json: {} })).status, 503);
  assert.equal((await s.post('/oauth/token', { form: {} })).status, 503);
  assert.equal((await s.get('/oauth/authorize')).status, 503);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer x' } }), null);
}, { env: {} }));

test('Registrierung: nur https oder http://localhost, keine Wildcards, keine Fragmente', mit(async (s) => {
  const ok = await s.post('/oauth/register', { json: { client_name: 'Claude <b>x</b>', redirect_uris: [REDIRECT, 'http://localhost:6274/cb'] } });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.token_endpoint_auth_method, 'none');
  assert.equal(ok.json.client_name, 'Claude <b>x</b>');
  assert.match(ok.json.client_id, /^[A-Za-z0-9_-]{16,}$/);
  for (const uri of ['http://evil.example/cb', 'https://*.evil.example/cb', 'javascript:alert(1)', 'https://claude.ai/cb#frag', 'ftp://x.example/cb', 'kein-uri']) {
    const r = await s.post('/oauth/register', { json: { client_name: 'X', redirect_uris: [uri] } });
    assert.equal(r.status, 400, uri);
    assert.equal(r.json.error, 'invalid_redirect_uri', uri);
  }
  assert.equal((await s.post('/oauth/register', { json: { client_name: 'X', redirect_uris: [] } })).status, 400);
  assert.equal((await s.post('/oauth/register', { json: { client_name: 'X', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' } })).json.error, 'invalid_client_metadata');
}));

const schreibeZustand = (s, clients, refresh) => {
  fs.mkdirSync(s.dataDir, { recursive: true });
  fs.writeFileSync(path.join(s.dataDir, 'oauth.json'), JSON.stringify({ version: 1, clients, refresh }));
};
const zwanzig = (s) => [...Array(20)].map((_, i) => ({ id: 'c' + i, name: 'C' + i, redirectUris: [REDIRECT], erstellt: new Date(s.jetzt()).toISOString() }));
const regBody = { json: { client_name: 'neu', redirect_uris: [REDIRECT] } };

test('Registrierung: 20 freigegebene Clients sind die Grenze (429)', mit(async (s) => {
  const clients = zwanzig(s);
  schreibeZustand(s, clients, clients.map((c) => ({ hash: 'h' + c.id, clientId: c.id, familie: 'f' + c.id, ablauf: s.jetzt() + 86400e3, benutzt: false })));
  const r = await s.post('/oauth/register', regBody);
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'too_many_clients');
}));

test('Registrierung: nie freigegebene Clients verfallen nach 1 h und blockieren nicht dauerhaft', mit(async (s) => {
  schreibeZustand(s, zwanzig(s), []);
  assert.equal((await s.post('/oauth/register', regBody)).status, 429);
  s.vor(61 * 60_000);
  assert.equal((await s.post('/oauth/register', regBody)).status, 201);
  assert.equal(s.oauth.clients().length, 1);
}));

test('Registrierung: höchstens 10 pro Stunde und IP', mit(async (s) => {
  for (let i = 0; i < 10; i++) assert.equal((await s.post('/oauth/register', regBody)).status, 201, 'Nr. ' + i);
  const r = await s.post('/oauth/register', regBody);
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'rate_limited');
  s.vor(61 * 60_000);
  assert.equal((await s.post('/oauth/register', regBody)).status, 201);
}));

test('kompletter Ablauf: authorize -> Editor-Freigabe -> Code -> Token -> Refresh mit Rotation', mit(async (s) => {
  const c = await s.registriere();
  const p = pkce();
  const a = await s.get(s.authUrl(c, p));
  assert.equal(a.status, 302);
  const loc = new URL(a.headers.location);
  assert.equal(loc.origin + loc.pathname, ORIGIN + '/editor/');
  const id = loc.hash.replace('#freigabe=', '');
  assert.match(id, /^[A-Za-z0-9_-]{20,}$/);
  assert.deepEqual(s.oauth.freigabeInfo(id), { clientName: 'Claude', weiterleitung: 'claude.ai', scope: 'entwuerfe' });
  const f = s.oauth.freigabeEntscheiden(id, true);
  const r = new URL(f.redirect);
  assert.equal(r.origin + r.pathname, REDIRECT);
  assert.equal(r.searchParams.get('state'), 'zustand-1');
  const t = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code: r.searchParams.get('code'), redirect_uri: REDIRECT, client_id: c.client_id, code_verifier: p.verifier } });
  assert.equal(t.status, 200, t.text);
  assert.equal(t.json.token_type, 'Bearer');
  assert.equal(t.json.expires_in, 3600);
  assert.equal(t.json.scope, 'entwuerfe');
  assert.equal(t.headers['cache-control'], 'no-store');
  assert.deepEqual(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), { clientId: c.client_id, scope: 'entwuerfe' });
  assert.equal(s.oauth.pruefeToken({ headers: {} }), null);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer falsch' } }), null);

  const r2 = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } });
  assert.equal(r2.status, 200, r2.text);
  assert.notEqual(r2.json.refresh_token, t.json.refresh_token);
  assert.ok(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + r2.json.access_token } }));
}));

test('Token-Endpunkt nimmt auch JSON an', mit(async (s) => {
  const h = await s.codeHolen();
  const t = await s.post('/oauth/token', { json: { grant_type: 'authorization_code', code: h.code, redirect_uri: REDIRECT, client_id: h.c.client_id, code_verifier: h.p.verifier } });
  assert.equal(t.status, 200, t.text);
}));

test('Refresh-Token wiederverwendet: ganze Kette widerrufen', mit(async (s) => {
  const { c, t } = await s.tokenHolen();
  const r2 = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } });
  assert.equal(r2.status, 200);
  const klau = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } });
  assert.equal(klau.status, 400);
  assert.equal(klau.json.error, 'invalid_grant');
  const danach = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: r2.json.refresh_token, client_id: c.client_id } });
  assert.equal(danach.status, 400);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + r2.json.access_token } }), null);
}));

test('falscher code_verifier und falsche redirect_uri -> invalid_grant', mit(async (s) => {
  const h = await s.codeHolen();
  const falsch = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code: h.code, redirect_uri: REDIRECT, client_id: h.c.client_id, code_verifier: pkce().verifier } });
  assert.equal(falsch.status, 400);
  assert.equal(falsch.json.error, 'invalid_grant');
  const h2 = await s.codeHolen();
  const andere = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code: h2.code, redirect_uri: 'https://claude.ai/anderer', client_id: h2.c.client_id, code_verifier: h2.p.verifier } });
  assert.equal(andere.json.error, 'invalid_grant');
}));

test('Code zweimal eingelöst: invalid_grant und die ausgegebenen Tokens werden widerrufen', mit(async (s) => {
  const { c, p, code, t } = await s.tokenHolen();
  const nochmal = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: c.client_id, code_verifier: p.verifier } });
  assert.equal(nochmal.status, 400);
  assert.equal(nochmal.json.error, 'invalid_grant');
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), null);
  const refresh = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } });
  assert.equal(refresh.status, 400);
}));

test('Code läuft nach 60 s ab; Access-Token nach 1 h; Refresh nach 30 Tagen; Freigabe nach 10 min', mit(async (s) => {
  const h = await s.codeHolen();
  s.vor(61_000);
  assert.equal((await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code: h.code, redirect_uri: REDIRECT, client_id: h.c.client_id, code_verifier: h.p.verifier } })).json.error, 'invalid_grant');

  const { t, c } = await s.tokenHolen();
  s.vor(3600_000 + 1000);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), null);
  s.vor(30 * 86400_000);
  assert.equal((await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } })).json.error, 'invalid_grant');

  const c2 = await s.registriere();
  const a = await s.get(s.authUrl(c2, pkce()));
  const id = new URL(a.headers.location).hash.replace('#freigabe=', '');
  s.vor(10 * 60_000 + 1000);
  assert.equal(s.oauth.freigabeInfo(id), null);
  assert.equal(s.oauth.freigabeEntscheiden(id, true), null);
}));

test('authorize: unbekannter Client oder nicht registrierte redirect_uri -> 400 ohne Weiterleitung', mit(async (s) => {
  const c = await s.registriere();
  const p = pkce();
  for (const u of [s.authUrl({ client_id: 'gibt-es-nicht' }, p), s.authUrl(c, p, { redirect_uri: 'https://evil.example/cb' }), s.authUrl(c, p, { redirect_uri: REDIRECT + '/' })]) {
    const r = await s.get(u);
    assert.equal(r.status, 400, u);
    assert.equal(r.headers.location, undefined);
  }
}));

test('authorize: Protokollfehler -> 400 JSON, nie eine Weiterleitung (kein Open Redirect)', mit(async (s) => {
  const c = await s.registriere();
  const p = pkce();
  const faelle = [
    [{ code_challenge: '' }, 'invalid_request'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ scope: 'live' }, 'invalid_scope'],
    [{ resource: 'https://anderer.example/mcp' }, 'invalid_target'],
  ];
  for (const [extra, fehler] of faelle) {
    const r = await s.get(s.authUrl(c, p, extra));
    assert.equal(r.status, 400, fehler);
    assert.equal(r.headers.location, undefined, fehler);
    assert.equal(r.json.error, fehler);
  }
  const ok = await s.get(s.authUrl(c, p, { resource: ORIGIN + '/mcp' }));
  assert.equal(new URL(ok.headers.location).origin, ORIGIN);
}));

test('Freigabe ablehnen: access_denied mit state; Freigabe ist einmalig', mit(async (s) => {
  const c = await s.registriere();
  const a = await s.get(s.authUrl(c, pkce()));
  const id = new URL(a.headers.location).hash.replace('#freigabe=', '');
  const nein = new URL(s.oauth.freigabeEntscheiden(id, false).redirect);
  assert.equal(nein.searchParams.get('error'), 'access_denied');
  assert.equal(nein.searchParams.get('state'), 'zustand-1');
  assert.equal(nein.searchParams.get('code'), null);
  assert.equal(s.oauth.freigabeEntscheiden(id, true), null);
  assert.equal(s.oauth.freigabeInfo(id), null);
}));

test('Client entfernen: Tokens, Refresh und offene Freigaben sind weg (auch nach Neustart)', mit(async (s) => {
  const { c, t } = await s.tokenHolen();
  assert.deepEqual(s.oauth.clients().map((x) => x.id), [c.client_id]);
  assert.equal(s.oauth.entferneClient(c.client_id), true);
  assert.equal(s.oauth.entferneClient(c.client_id), false);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), null);
  assert.equal((await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } })).status, 400);
  assert.deepEqual(s.neuLaden().clients(), []);
}));

test('Refresh-Token überlebt einen Neustart; Entfernen per CLI (fremder Prozess) wirkt auf laufenden Server', mit(async (s) => {
  const { c, t } = await s.tokenHolen();
  const neu = s.neuLaden();
  assert.ok(neu.clients().length === 1);
  // „CLI": zweite Instanz entfernt den Client in der Datei; der laufende Server muss es bemerken.
  neu.entferneClient(c.client_id);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), null);
}));

test('Widerrufen: Refresh- oder Access-Token widerrufen die Kette; immer 200', mit(async (s) => {
  const { c, t } = await s.tokenHolen();
  assert.equal((await s.post('/oauth/widerrufen', { form: { token: 'unbekannt' } })).status, 200);
  assert.equal((await s.post('/oauth/widerrufen', { form: { token: t.json.refresh_token, client_id: c.client_id } })).status, 200);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + t.json.access_token } }), null);
  assert.equal((await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.json.refresh_token, client_id: c.client_id } })).status, 400);
}));

test('unbekannter grant_type -> unsupported_grant_type; Logzeilen ohne Query bei /oauth/', mit(async (s) => {
  assert.equal((await s.post('/oauth/token', { form: { grant_type: 'password' } })).json.error, 'unsupported_grant_type');
  const c = await s.registriere();
  await s.get(s.authUrl(c, pkce()));
  assert.ok(s.lines.some((l) => l.includes('"GET /oauth/authorize"')));
  assert.equal(s.lines.some((l) => l.includes('code_challenge') || l.includes('state=')), false);
}));

test('Datei oauth.json enthält nur Hashes, keine Klartext-Tokens', mit(async (s) => {
  const { t } = await s.tokenHolen();
  const inhalt = fs.readFileSync(path.join(s.dataDir, 'oauth.json'), 'utf8');
  assert.equal(inhalt.includes(t.json.refresh_token), false);
  assert.equal(inhalt.includes(t.json.access_token), false);
}));

test('Refresh-Rotation: pro Kette bleiben nur wenige verbrauchte Einträge in der Datei', mit(async (s) => {
  const { c, t } = await s.tokenHolen();
  let refresh = t.json.refresh_token;
  for (let i = 0; i < 12; i++) {
    const r = await s.post('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: refresh, client_id: c.client_id } });
    assert.equal(r.status, 200, 'Runde ' + i);
    refresh = r.json.refresh_token;
  }
  const datei = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'oauth.json'), 'utf8'));
  assert.equal(datei.refresh.length <= 4, true, 'Einträge: ' + datei.refresh.length);
  // Der zuletzt verbrauchte Token löst weiter die Wiederverwendungserkennung aus.
  const letzter = datei.refresh.filter((x) => x.benutzt).length;
  assert.equal(letzter >= 1, true);
}));

test('höchstens 10 Ketten je Client: die ältesten werden entfernt', mit(async (s) => {
  const c = await s.registriere();
  const tokens = [];
  for (let i = 0; i < 12; i++) {
    const p = pkce();
    const a = await s.get(s.authUrl(c, p));
    const id = new URL(a.headers.location).hash.replace('#freigabe=', '');
    const code = new URL(s.oauth.freigabeEntscheiden(id, true).redirect).searchParams.get('code');
    const t = await s.post('/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: c.client_id, code_verifier: p.verifier } });
    assert.equal(t.status, 200, 'Runde ' + i);
    tokens.push(t.json);
  }
  const datei = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'oauth.json'), 'utf8'));
  assert.equal(new Set(datei.refresh.map((x) => x.familie)).size, 10);
  assert.equal(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + tokens[0].access_token } }), null, 'älteste Kette widerrufen');
  assert.ok(s.oauth.pruefeToken({ headers: { authorization: 'Bearer ' + tokens[11].access_token } }));
}));
