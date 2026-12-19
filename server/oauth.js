'use strict';
// OAuth 2.1 für den MCP-Connector: Authorization Code + PKCE (S256), öffentliche Clients mit dynamischer
// Registrierung, Refresh-Token mit Rotation. Ein Scope: "entwuerfe" (nur Entwürfe anlegen, nie veröffentlichen).
// Die Freigabe geschieht im Editor (Sitzung + Passkey): /oauth/authorize legt eine Anfrage ab und leitet zu
// <origin>/editor/#freigabe=<id>; der Editor ruft freigabeInfo/freigabeEntscheiden (über editor-api.js).
// Datei <dataDir>/oauth.json {version:1, clients:[], refresh:[]}: nur Hashes. Codes, Access-Token und offene
// Freigaben liegen nur im Speicher. Nie geloggt oder zurückgegeben: Tokens, Codes, Challenges, Query von /oauth/*.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { mitSperre } = require('./datei-sperre');
const { konfiguration } = require('./editor-sitzung');
const { JSON_HEADERS, ipVon, leseJson, createLimiter } = require('./editor-http');

const DATEI = 'oauth.json';
const SCOPE = 'entwuerfe';
const CODE_TTL = 60e3;
const BENUTZT_TTL = 10 * 60e3;
const ACCESS_TTL = 3600e3;
const REFRESH_TTL = 30 * 86400e3;
const FREIGABE_TTL = 10 * 60e3;
const MAX_CLIENTS = 20;
const UNBESTAETIGT_TTL = 3600e3; // Clients, die nie freigegeben wurden, verfallen nach 1 h
const REGISTRIERUNGEN_PRO_STUNDE = 10; // je IP
const MAX_VERBRAUCHT = 3; // verbrauchte Refresh-Token je Kette (für die Wiederverwendungserkennung)
const MAX_KETTEN = 10; // Ketten (Freigaben) je Client
const MAX_FREIGABEN = 200;
const MAX_URIS = 5;
const RATE_LIMIT = 30; // pro IP und Minute, alle Routen zusammen
const MAX_BODY = 16384;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const istObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

function redirectUriOk(uri) {
  if (typeof uri !== 'string' || !uri || uri.length > 2048 || uri.includes('*') || uri.includes('#')) return false;
  let u;
  try { u = new URL(uri); } catch { return false; }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]');
}

// application/x-www-form-urlencoded (RFC 6749) oder JSON -> flaches Objekt.
function leseBody(req) {
  if (/^application\/json\b/i.test(req.headers['content-type'] || '')) return leseJson(req, MAX_BODY);
  return new Promise((resolve, reject) => {
    if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] || '')) return reject(Object.assign(new Error('type'), { status: 415 }));
    let size = 0;
    const teile = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { if (size - c.length <= MAX_BODY) reject(Object.assign(new Error('size'), { status: 413 })); return; }
      teile.push(c);
    });
    req.on('end', () => { if (size <= MAX_BODY) resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(teile).toString('utf8')))); });
    req.on('error', reject);
  });
}

function createOauth({ env = process.env, dataDir, jetzt = () => Date.now(), random = crypto.randomBytes } = {}) {
  const cfg = konfiguration(env);
  const dir = dataDir || env.EDITOR_DATA_DIR || '/data/editor';
  const pfad = path.join(dir, DATEI);
  const now = () => +jetzt();
  const limited = createLimiter(RATE_LIMIT, now);
  const limitedReg = createLimiter(REGISTRIERUNGEN_PRO_STUNDE, now, 3600e3);
  const zufall = (n) => Buffer.from(random(n)).toString('base64url');

  const freigaben = new Map(); // id -> {clientId, redirectUri, state, challenge, scope, ablauf}
  const codes = new Map(); // sha(code) -> {clientId, redirectUri, challenge, scope, familie, ablauf}
  const benutzteCodes = new Map(); // sha(code) -> {familie, ablauf}
  const zugriff = new Map(); // sha(access) -> {clientId, familie, ablauf}

  // null = Datei unlesbar/falsch aufgebaut (nie überschreiben); fehlende Datei = leer.
  function leseDatei() {
    let t;
    try { t = fs.readFileSync(pfad, 'utf8'); } catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR' ? { version: 1, clients: [], refresh: [] } : null; }
    try {
      const o = JSON.parse(t);
      return istObjekt(o) && o.version === 1 && Array.isArray(o.clients) && Array.isArray(o.refresh) ? o : null;
    } catch { return null; }
  }
  // Nur lesen (Ergebnis nie verändern): gemerkt, solange die Datei unverändert ist (schreibe() ersetzt sie per
  // rename, also neue inode). Fremde Prozesse (CLI) wirken so beim nächsten Aufruf. aendere() liest immer frisch.
  let gemerkt = null; // {schluessel, wert}
  function lese() {
    let st;
    try { st = fs.statSync(pfad); } catch { gemerkt = null; return leseDatei(); }
    const schluessel = `${st.ino}:${st.mtimeMs}:${st.size}`;
    if (gemerkt && gemerkt.schluessel === schluessel) return gemerkt.wert;
    const wert = leseDatei();
    gemerkt = wert === null ? null : { schluessel, wert };
    return wert;
  }
  function schreibe(o) {
    const tmp = pfad + '.tmp-' + process.pid + '-' + zufall(4);
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, JSON.stringify(o, null, 2) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, pfad);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* nichts da */ }
      throw Object.assign(new Error('Schreiben fehlgeschlagen'), { art: 'nicht_verfuegbar' });
    }
  }
  // Lesen-Ändern-Schreiben unter der gemeinsamen Dateisperre (Server und CLI).
  function aendere(fn) {
    try {
      return mitSperre(dir, () => {
        const o = leseDatei();
        if (o === null) throw Object.assign(new Error('oauth.json nicht lesbar'), { art: 'nicht_verfuegbar' });
        const t = now();
        o.refresh = o.refresh.filter((r) => r && r.ablauf > t);
        const r = fn(o);
        schreibe(o);
        return r;
      });
    } catch (e) {
      if (e.art === 'gesperrt') throw Object.assign(new Error('gesperrt'), { art: 'nicht_verfuegbar' });
      throw e;
    }
  }

  function widerrufeFamilie(o, familie) {
    o.refresh = o.refresh.filter((r) => r.familie !== familie);
    for (const [k, v] of zugriff) if (v.familie === familie) zugriff.delete(k);
  }
  const clientVon = (o, id) => (o && o.clients.find((c) => c.id === id)) || null;

  function neueTokens(o, clientId, familie) {
    const access = zufall(32);
    const refresh = zufall(32);
    const t = now();
    zugriff.set(sha(access), { clientId, familie, ablauf: t + ACCESS_TTL });
    o.refresh.push({ hash: sha(refresh), clientId, familie, ablauf: t + REFRESH_TTL, benutzt: false });
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: SCOPE };
  }

  function raeume() {
    const t = now();
    for (const [k, v] of freigaben) if (v.ablauf <= t) freigaben.delete(k);
    for (const [k, v] of codes) if (v.ablauf <= t) codes.delete(k);
    for (const [k, v] of benutzteCodes) if (v.ablauf <= t) benutzteCodes.delete(k);
    for (const [k, v] of zugriff) if (v.ablauf <= t) zugriff.delete(k);
  }

  // --- Freigabe im Editor ------------------------------------------------------------------
  function freigabeInfo(id) {
    raeume();
    const f = typeof id === 'string' ? freigaben.get(id) : null;
    if (!f) return null;
    const c = clientVon(lese(), f.clientId);
    if (!c) return null;
    return { clientName: c.name, weiterleitung: new URL(f.redirectUri).host, scope: f.scope };
  }

  // Einmalig. -> { redirect } (mit code oder error=access_denied) oder null (unbekannt/abgelaufen).
  function freigabeEntscheiden(id, erlauben) {
    raeume();
    const f = typeof id === 'string' ? freigaben.get(id) : null;
    if (!f) return null;
    freigaben.delete(id);
    if (!clientVon(lese(), f.clientId)) return null;
    const url = new URL(f.redirectUri);
    if (erlauben === true) {
      const code = zufall(32);
      codes.set(sha(code), { clientId: f.clientId, redirectUri: f.redirectUri, challenge: f.challenge, scope: f.scope, familie: zufall(16), ablauf: now() + CODE_TTL });
      url.searchParams.set('code', code);
    } else {
      url.searchParams.set('error', 'access_denied');
    }
    if (f.state) url.searchParams.set('state', f.state);
    return { redirect: url.href };
  }

  // --- Bearer-Prüfung für /mcp --------------------------------------------------------------
  function pruefeToken(req) {
    if (!cfg) return null;
    const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec((req && req.headers && req.headers.authorization) || '');
    if (!m) return null;
    const z = zugriff.get(sha(m[1]));
    if (!z || z.ablauf <= now()) return null;
    if (!clientVon(lese(), z.clientId)) { zugriff.delete(sha(m[1])); return null; } // per CLI entfernt
    return { clientId: z.clientId, scope: SCOPE };
  }

  function clients() {
    const o = lese();
    return o ? o.clients.map((c) => ({ id: c.id, name: c.name, erstellt: c.erstellt })) : [];
  }

  function entferneClient(id) {
    const gefunden = aendere((o) => {
      const da = o.clients.some((c) => c.id === id);
      o.clients = o.clients.filter((c) => c.id !== id);
      o.refresh = o.refresh.filter((r) => r.clientId !== id);
      return da;
    });
    for (const m of [zugriff, codes, freigaben]) for (const [k, v] of m) if (v.clientId === id) m.delete(k);
    return gefunden;
  }

  // --- HTTP -------------------------------------------------------------------------------
  const antwort = (res, send, status, obj, extra) => send(res, status, { ...JSON_HEADERS, Pragma: 'no-cache', ...(extra || {}) }, JSON.stringify(obj) + '\n');
  const umleiten = (res, send, ziel) => send(res, 302, { Location: ziel, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }, undefined);

  // Gemeinsames Gerüst für die POST-Routen: Rate-Limit, Konfiguration, Body.
  function post(fn) {
    return async (req, res, send) => {
      if (limited(ipVon(req))) return antwort(res, send, 429, { error: 'rate_limited' });
      if (!cfg) return antwort(res, send, 503, { error: 'oauth_aus' });
      let body;
      try { body = await leseBody(req); } catch (e) { return antwort(res, send, e.status || 400, { error: 'invalid_request' }); }
      try { return fn(body, res, send, req); } catch (e) {
        return antwort(res, send, e.art === 'nicht_verfuegbar' ? 503 : 500, { error: e.art === 'nicht_verfuegbar' ? 'temporarily_unavailable' : 'server_error' });
      }
    };
  }

  const wellKnown = (obj) => (req, res, send) => {
    if (!cfg) return antwort(res, send, 404, { error: 'not_found' });
    return antwort(res, send, 200, obj(), { 'Cache-Control': 'public, max-age=300' });
  };
  const ressource = wellKnown(() => ({
    resource: cfg.origin + '/mcp', authorization_servers: [cfg.origin], scopes_supported: [SCOPE], bearer_methods_supported: ['header'],
  }));
  const server = wellKnown(() => ({
    issuer: cfg.origin,
    authorization_endpoint: cfg.origin + '/oauth/authorize',
    token_endpoint: cfg.origin + '/oauth/token',
    registration_endpoint: cfg.origin + '/oauth/register',
    revocation_endpoint: cfg.origin + '/oauth/widerrufen',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
  }));

  const registrieren = post((body, res, send, req) => {
    if (limitedReg(ipVon(req))) return antwort(res, send, 429, { error: 'rate_limited' });
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || uris.length > MAX_URIS || !uris.every(redirectUriOk)) {
      return antwort(res, send, 400, { error: 'invalid_redirect_uri', error_description: 'Nur https (oder http://localhost), ohne Wildcard und Fragment.' });
    }
    if (body.token_endpoint_auth_method !== undefined && body.token_endpoint_auth_method !== 'none') {
      return antwort(res, send, 400, { error: 'invalid_client_metadata', error_description: 'Nur öffentliche Clients (none).' });
    }
    const name = typeof body.client_name === 'string' && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : 'KI-Client';
    const r = aendere((o) => {
      // Nie freigegebene Clients verfallen; so kann niemand durch Massenregistrierung dauerhaft blockieren.
      const t = now();
      const freigegeben = new Set(o.refresh.map((r) => r.clientId));
      o.clients = o.clients.filter((c) => freigegeben.has(c.id) || t - Date.parse(c.erstellt) < UNBESTAETIGT_TTL);
      if (o.clients.length >= MAX_CLIENTS) return null;
      const c = { id: zufall(18), name, redirectUris: uris.slice(), erstellt: new Date(now()).toISOString() };
      o.clients.push(c);
      return c;
    });
    if (!r) return antwort(res, send, 429, { error: 'too_many_clients' });
    return antwort(res, send, 201, {
      client_id: r.id, client_name: r.name, redirect_uris: r.redirectUris, grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE, client_id_issued_at: Math.floor(now() / 1000),
    });
  });

  function autorisieren(req, res, send) {
    if (limited(ipVon(req))) return antwort(res, send, 429, { error: 'rate_limited' });
    if (!cfg) return antwort(res, send, 503, { error: 'oauth_aus' });
    const q = new URL(req.url, 'http://localhost').searchParams;
    const o = lese();
    const c = o && clientVon(o, q.get('client_id'));
    const uri = q.get('redirect_uri');
    // Ohne gültigen Client und exakt registrierte redirect_uri nie umleiten.
    if (!c || typeof uri !== 'string' || !c.redirectUris.includes(uri)) {
      return antwort(res, send, 400, { error: 'invalid_request', error_description: 'Unbekannter Client oder redirect_uri nicht registriert.' });
    }
    const state = q.get('state') || '';
    // Protokollfehler nie per Weiterleitung (sonst wäre /oauth/authorize ein offener Redirect für jede registrierte URI).
    const fehler = (code) => antwort(res, send, 400, { error: code });
    if (q.get('response_type') !== 'code') return fehler('unsupported_response_type');
    const challenge = q.get('code_challenge') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || q.get('code_challenge_method') !== 'S256') return fehler('invalid_request');
    const scope = q.get('scope');
    if (scope !== null && scope.split(' ').filter(Boolean).some((s) => s !== SCOPE)) return fehler('invalid_scope');
    const resource = q.get('resource');
    if (resource !== null && resource !== cfg.origin + '/mcp') return fehler('invalid_target');
    raeume();
    while (freigaben.size >= MAX_FREIGABEN) freigaben.delete(freigaben.keys().next().value);
    const id = zufall(24);
    freigaben.set(id, { clientId: c.id, redirectUri: uri, state: state.slice(0, 512), challenge, scope: SCOPE, ablauf: now() + FREIGABE_TTL });
    return umleiten(res, send, cfg.origin + '/editor/#freigabe=' + id);
  }

  const fehlerGrant = (res, send) => antwort(res, send, 400, { error: 'invalid_grant' });

  const token = post((body, res, send) => {
    raeume();
    if (body.grant_type === 'authorization_code') {
      const { code, redirect_uri: uri, client_id: clientId, code_verifier: verifier } = body;
      if (![code, uri, clientId, verifier].every((x) => text(x, 2048))) return antwort(res, send, 400, { error: 'invalid_request' });
      const h = sha(code);
      const benutzt = benutzteCodes.get(h);
      if (benutzt) { aendere((o) => widerrufeFamilie(o, benutzt.familie)); return fehlerGrant(res, send); }
      const e = codes.get(h);
      codes.delete(h);
      if (!e) return fehlerGrant(res, send);
      benutzteCodes.set(h, { familie: e.familie, ablauf: now() + BENUTZT_TTL });
      if (e.clientId !== clientId || e.redirectUri !== uri || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)
        || crypto.createHash('sha256').update(verifier).digest('base64url') !== e.challenge) return fehlerGrant(res, send);
      const t = aendere((o) => {
        if (!clientVon(o, clientId)) return null;
        const neu = neueTokens(o, clientId, e.familie);
        // Höchstens MAX_KETTEN Ketten je Client: die ältesten (zuerst eingetragenen) werden widerrufen.
        const ketten = [...new Set(o.refresh.filter((x) => x.clientId === clientId).map((x) => x.familie))];
        for (const f of ketten.slice(0, Math.max(0, ketten.length - MAX_KETTEN))) widerrufeFamilie(o, f);
        return neu;
      });
      return t ? antwort(res, send, 200, t) : fehlerGrant(res, send);
    }
    if (body.grant_type === 'refresh_token') {
      const { refresh_token: rt, client_id: clientId } = body;
      if (![rt, clientId].every((x) => text(x, 2048))) return antwort(res, send, 400, { error: 'invalid_request' });
      const t = aendere((o) => {
        const r = o.refresh.find((x) => x.hash === sha(rt));
        if (!r || r.clientId !== clientId || !clientVon(o, clientId)) return null;
        if (r.benutzt) { widerrufeFamilie(o, r.familie); return null; } // Wiederverwendung: ganze Kette weg
        r.benutzt = true;
        const neu = neueTokens(o, clientId, r.familie);
        // Nur die letzten verbrauchten Token der Kette bleiben (Wiederverwendungserkennung), sonst wächst die Datei.
        const verbraucht = o.refresh.filter((x) => x.familie === r.familie && x.benutzt);
        for (const alt of verbraucht.slice(0, Math.max(0, verbraucht.length - MAX_VERBRAUCHT))) o.refresh.splice(o.refresh.indexOf(alt), 1);
        return neu;
      });
      return t ? antwort(res, send, 200, t) : fehlerGrant(res, send);
    }
    return antwort(res, send, 400, { error: 'unsupported_grant_type' });
  });

  const widerrufen = post((body, res, send) => {
    if (text(body.token, 2048)) {
      const h = sha(body.token);
      const z = zugriff.get(h);
      aendere((o) => {
        const r = o.refresh.find((x) => x.hash === h);
        const familie = r ? r.familie : (z ? z.familie : null);
        if (familie) widerrufeFamilie(o, familie);
      });
    }
    return antwort(res, send, 200, {});
  });

  return {
    freigabeInfo,
    freigabeEntscheiden,
    pruefeToken,
    clients,
    entferneClient,
    routes: {
      '/.well-known/oauth-protected-resource': { method: 'GET', handler: ressource },
      '/.well-known/oauth-protected-resource/mcp': { method: 'GET', handler: ressource },
      '/.well-known/oauth-authorization-server': { method: 'GET', handler: server },
      '/oauth/register': { method: 'POST', handler: registrieren },
      '/oauth/authorize': { method: 'GET', handler: autorisieren },
      '/oauth/token': { method: 'POST', handler: token },
      '/oauth/widerrufen': { method: 'POST', handler: widerrufen },
    },
  };
}

module.exports = { createOauth, redirectUriOk };
