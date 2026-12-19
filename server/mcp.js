'use strict';
// MCP-Endpunkt für die KI der Inhaberin (Streamable HTTP, nur POST und JSON-Antworten, kein SSE, kein SDK).
// Geschützt durch OAuth (oauth.pruefeToken, Scope "entwuerfe"). Die KI kann Texte lesen und Entwürfe anlegen;
// nichts davon ist live: veröffentlicht wird nur im Editor (Sitzung + Passkey). Kein Tool veröffentlicht oder löscht.
// Logzeilen: nur Client-ID, Tool/Methode und Ergebnis-Code. Nie Texte, Begründungen oder Tokens.
const { konfiguration } = require('./editor-sitzung');
const { meldungUrl } = require('./editor-api');
const { JSON_HEADERS, ipVon, createLimiter } = require('./editor-http');
const W = require('../site/lib/testwaechter.js');

const MAX_BODY = 256 * 1024;
const RATE_LIMIT = 60; // pro IP und Minute
const MELDUNG_TIMEOUT = 5000;
const VERSIONEN = ['2025-06-18', '2025-03-26', '2024-11-05'];
const ANLEITUNG = 'Du hilfst der Inhaberin von Gruppe 42, die Texte ihrer Selbsttests zu formulieren. '
  + 'Lies Texte mit text_lesen und lege Änderungen mit entwurf_anlegen als Vorschlag ab. Ein Entwurf ist noch nicht live: '
  + 'Die Inhaberin prüft ihn im Editor (/editor/) und veröffentlicht ihn dort selbst. Lies zuerst regeln_lesen.';

const istObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const istText = (v) => typeof v === 'string';

function regelnText() {
  const g = W.GRENZEN;
  return [
    'Was du hier tun kannst: Texte der Selbsttests lesen und Änderungen als Entwurf vorschlagen. Nichts wird live, bis die Inhaberin den Entwurf im Editor übernimmt.',
    'Änderbar sind nur Textfelder (Fragen, Antworten, Ergebnistexte, Beschreibungen). Struktur, Namen, Titel und die Veröffentlichung (sichtbar) sind nicht änderbar.',
    `Längen: kurze Felder höchstens ${g.kurz} Zeichen, mittlere ${g.mittel}, lange ${g.lang}.`,
    'Erlaubt ist nur reiner Text: kein HTML (kein "<"), keine Links, kein "*" für Hervorhebungen (nur dort, wo der Text es schon verwendet). Platzhalter wie {names} müssen erhalten bleiben.',
    'Die Tests duzen ("du"), die übrige Website siezt. Behalte den Ton und die Bedeutung bei, außer die Inhaberin will ausdrücklich etwas anderes.',
    'Pro Stunde sind höchstens 20 neue Entwürfe möglich, offen höchstens 20. Gib bei entwurf_anlegen eine kurze Begründung an.',
  ].join('\n');
}

const TOOLS = [
  { name: 'tests_auflisten', description: 'Listet alle Selbsttests (id, titel, sichtbar).', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'regeln_lesen', description: 'Regeln für Texte: änderbare Felder, Längen, erlaubte Zeichen, Ablauf. Zuerst lesen.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  {
    name: 'text_lesen',
    description: 'Liest die aktuellen Texte eines Tests. Ohne pfad: Liste aller änderbaren Felder (datei, pfad, text). Mit datei und pfad: der Text dieses Felds.',
    inputSchema: {
      type: 'object',
      properties: { testId: { type: 'string' }, datei: { type: 'string', enum: ['test', 'eintrag'] }, pfad: { type: 'string', description: 'z. B. questions[0].text' } },
      required: ['testId'],
      additionalProperties: false,
    },
  },
  {
    name: 'entwurf_anlegen',
    description: 'Legt einen Entwurf mit Textänderungen an. Der Entwurf ist NICHT live; die Inhaberin prüft und veröffentlicht ihn im Editor.',
    inputSchema: {
      type: 'object',
      properties: {
        testId: { type: 'string' },
        aenderungen: {
          type: 'array',
          items: {
            type: 'object',
            properties: { datei: { type: 'string', enum: ['test', 'eintrag'] }, pfad: { type: 'string' }, neu: { type: 'string', description: 'Der neue Text' } },
            required: ['datei', 'pfad', 'neu'],
            additionalProperties: false,
          },
        },
        begruendung: { type: 'string', description: 'Kurze Begründung für die Inhaberin' },
      },
      required: ['testId', 'aenderungen'],
      additionalProperties: false,
    },
  },
  { name: 'entwuerfe_auflisten', description: 'Listet deine offenen Entwürfe (noch nicht übernommen oder verworfen).', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  {
    name: 'verlauf',
    description: 'Die letzten Änderungen eines Tests (Zeit, wer, welche Felder). Ohne Texte.',
    inputSchema: { type: 'object', properties: { testId: { type: 'string' } }, required: ['testId'], additionalProperties: false },
  },
];

// Eingabefehler eines Tools: wird als isError-Ergebnis geliefert.
function eingabe(text) { return Object.assign(new Error(text), { art: 'eingabe' }); }

// Rohtext des Bodys mit Größenlimit; Fehler tragen .status (413).
function leseRoh(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const teile = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { if (size - c.length <= max) reject(Object.assign(new Error('size'), { status: 413 })); return; }
      teile.push(c);
    });
    req.on('end', () => { if (size <= max) resolve(Buffer.concat(teile).toString('utf8')); });
    req.on('error', reject);
  });
}

function createMcp({ env = process.env, inhalte, entwuerfe, oauth, log = () => {}, fetch: fetchFn = globalThis.fetch, jetzt = () => Date.now() }) {
  const cfg = konfiguration(env);
  const url = meldungUrl(env.EDITOR_MELDUNG_URL);
  const limited = createLimiter(RATE_LIMIT, () => +jetzt());

  // Nur ein Hinweis, nie Texte; Fehler werden ignoriert.
  function melde() {
    if (!url || typeof fetchFn !== 'function') return;
    try {
      const body = JSON.stringify({ titel: 'Test-Editor: KI-Vorschlag', text: 'Ein KI-Vorschlag wartet im Editor auf Ihre Prüfung' });
      Promise.resolve(fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(MELDUNG_TIMEOUT) })).catch(() => {});
    } catch { /* ignoriert */ }
  }

  const clientName = (id) => { const c = oauth.clients().find((x) => x.id === id); return c ? c.name : 'KI'; };
  const json = (v) => JSON.stringify(v, null, 2);

  // Werkzeuge: (args, token) -> Text; Fehler mit .art als isError-Ergebnis.
  const werkzeug = {
    tests_auflisten: () => json(inhalte.liste()),
    regeln_lesen: () => regelnText(),
    text_lesen: (a) => {
      if (!istText(a.testId)) throw eingabe('testId fehlt');
      if (a.pfad === undefined) return json(inhalte.felder(a.testId));
      const datei = a.datei === undefined ? 'test' : a.datei;
      if ((datei !== 'test' && datei !== 'eintrag') || !istText(a.pfad)) throw eingabe('datei oder pfad ungültig');
      const t = inhalte.textAn(a.testId, datei, a.pfad);
      if (t === null) throw eingabe('Dieses Feld ist nicht änderbar');
      return t;
    },
    entwurf_anlegen: (a, tok) => {
      if (!istText(a.testId) || !Array.isArray(a.aenderungen) || !a.aenderungen.length
        || !a.aenderungen.every((x) => istObjekt(x) && istText(x.datei) && istText(x.pfad) && istText(x.neu))) {
        throw eingabe('Ungültige Eingabe: testId und aenderungen [{datei, pfad, neu}] sind nötig');
      }
      if (a.begruendung !== undefined && !istText(a.begruendung)) throw eingabe('begruendung muss Text sein');
      const r = entwuerfe.anlegen({
        testId: a.testId,
        aenderungen: a.aenderungen.map((x) => ({ datei: x.datei, pfad: x.pfad, neu: x.neu })),
        begruendung: a.begruendung,
        client: { id: tok.clientId, name: clientName(tok.clientId) },
      });
      melde();
      return `Entwurf ${r.id} angelegt. Er ist noch nicht live: Die Inhaberin prüft ihn im Editor (/editor/) und veröffentlicht ihn dort selbst.`;
    },
    entwuerfe_auflisten: (a, tok) => json(entwuerfe.liste().filter((e) => e.client.id === tok.clientId).map((e) => ({
      id: e.id, testId: e.testId, begruendung: e.begruendung, erstellt: e.erstellt, veraltet: e.veraltet,
      aenderungen: e.aenderungen.map((x) => ({ datei: x.datei, pfad: x.pfad, neu: x.neu })),
    }))),
    verlauf: (a) => {
      if (!istText(a.testId)) throw eingabe('testId fehlt');
      return json(inhalte.verlauf(a.testId, 10).map((z) => ({
        nr: z.nr, zeit: z.zeit, wer: z.wer, felder: (Array.isArray(z.aenderungen) ? z.aenderungen : []).map((x) => x.pfad),
      })));
    },
  };

  // Fehler -> [Code fürs Log, Text für die KI]
  function fehlerVon(e) {
    switch (e && e.art) {
      case 'eingabe': return ['eingabe', e.message];
      case 'unbekannt': return ['unbekannt', 'Unbekannter Test oder Eintrag.'];
      case 'ungueltig': return ['ungueltig', 'Abgelehnt: ' + (Array.isArray(e.meldungen) ? e.meldungen.map((m) => (m.pfad ? m.pfad + ': ' : '') + m.meldung).join('; ') : e.message)];
      case 'limit': return ['limit', e.message + '. Zu viele Entwürfe: bitte später erneut versuchen.'];
      case 'konflikt': return ['konflikt', 'Der Text hat sich inzwischen geändert.'];
      case 'nicht_verfuegbar': return ['nicht_verfuegbar', 'Gerade nicht verfügbar. Bitte später erneut versuchen.'];
      default: return ['fehler', 'Interner Fehler.'];
    }
  }

  function rufe(name, args, tok) {
    try {
      const text = werkzeug[name](args, tok);
      log(`mcp: client=${tok.clientId} tool=${name} ok`);
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      const [code, text] = fehlerVon(e);
      log(`mcp: client=${tok.clientId} tool=${name} ${code}`);
      return { content: [{ type: 'text', text }], isError: true };
    }
  }

  const rpcFehler = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  async function handler(req, res, send) {
    const reply = (status, obj, extra) => send(res, status, { ...JSON_HEADERS, ...(extra || {}) }, obj === undefined ? undefined : JSON.stringify(obj) + '\n');
    if (limited(ipVon(req))) return reply(429, { error: 'rate_limited' });
    if (!cfg || !oauth || !inhalte || !entwuerfe) return reply(503, { error: 'mcp_aus' });
    const tok = oauth.pruefeToken(req);
    if (!tok) {
      return reply(401, { error: 'unauthorized' }, { 'WWW-Authenticate': `Bearer resource_metadata="${cfg.origin}/.well-known/oauth-protected-resource", scope="entwuerfe"` });
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return reply(415, { error: 'unsupported_media_type' });
    let roh;
    try { roh = await leseRoh(req, MAX_BODY); } catch (e) { return reply(e.status || 400, { error: 'bad_request' }); }
    let msg;
    try { msg = JSON.parse(roh); } catch { return reply(400, rpcFehler(null, -32700, 'Parse error')); }
    if (!istObjekt(msg) || msg.jsonrpc !== '2.0' || !istText(msg.method)) return reply(400, rpcFehler(istObjekt(msg) && 'id' in msg ? msg.id : null, -32600, 'Invalid Request'));
    const hatId = 'id' in msg;
    if (!hatId) return reply(202, undefined); // Benachrichtigung (z. B. notifications/initialized)
    const id = msg.id;
    const params = istObjekt(msg.params) ? msg.params : {};
    switch (msg.method) {
      case 'initialize': {
        log(`mcp: client=${tok.clientId} method=initialize ok`);
        const v = VERSIONEN.includes(params.protocolVersion) ? params.protocolVersion : VERSIONEN[0];
        return reply(200, { jsonrpc: '2.0', id, result: { protocolVersion: v, capabilities: { tools: {} }, serverInfo: { name: 'gruppe42-tests', version: '1.0.0' }, instructions: ANLEITUNG } });
      }
      case 'ping': return reply(200, { jsonrpc: '2.0', id, result: {} });
      case 'tools/list': return reply(200, { jsonrpc: '2.0', id, result: { tools: TOOLS } });
      case 'tools/call': {
        if (!istText(params.name) || !Object.prototype.hasOwnProperty.call(werkzeug, params.name)) return reply(200, rpcFehler(id, -32602, 'Unbekanntes Tool'));
        const args = params.arguments === undefined ? {} : params.arguments;
        if (!istObjekt(args)) return reply(200, rpcFehler(id, -32602, 'arguments muss ein Objekt sein'));
        return reply(200, { jsonrpc: '2.0', id, result: rufe(params.name, args, tok) });
      }
      default: return reply(200, rpcFehler(id, -32601, 'Method not found'));
    }
  }

  return { routes: { '/mcp': { method: 'POST', handler } } };
}

module.exports = { createMcp };
