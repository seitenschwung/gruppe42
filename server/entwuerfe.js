'use strict';
// Entwürfe der KI (MCP): legt Textänderungen nur ab, geprüft vom Wächter (inhalte.pruefeAenderungen).
// Live geht ein Entwurf erst durch uebernehmen() im Editor (Sitzung + Passkey), das inhalte.speichere aufruft.
// Datei: <dataDir>/entwuerfe.json {version:1, entwuerfe:[...]}. Unlesbar -> nie überschreiben (nicht_verfuegbar).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { mitSperre } = require('./datei-sperre');

const DATEI = 'entwuerfe.json';
const MAX_OFFEN = 20;
const MAX_PRO_STUNDE = 20;
const STUNDE = 60 * 60 * 1000;
const MAX_AENDERUNGEN = 50;
const MAX_BEGRUENDUNG = 500;
const MAX_CLIENT_NAME = 80;

function fehler(art, text, extra) {
  const e = new Error(text);
  e.art = art;
  return Object.assign(e, extra || {});
}
const istObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const kuerze = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');

function createEntwuerfe({ dataDir, inhalte, jetzt = () => new Date(), random = crypto.randomBytes }) {
  const pfad = path.join(dataDir, DATEI);
  const stunden = new Map(); // clientId -> Zeitstempel (ms) der letzten Anlagen

  // null = Datei vorhanden, aber unlesbar/falsch aufgebaut. Fehlende Datei = leer.
  function lese() {
    let text;
    try { text = fs.readFileSync(pfad, 'utf8'); } catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR' ? { version: 1, entwuerfe: [] } : null; }
    try {
      const o = JSON.parse(text);
      return istObjekt(o) && o.version === 1 && Array.isArray(o.entwuerfe) ? o : null;
    } catch (e) { return null; }
  }
  function schreibe(o) {
    const tmp = pfad + '.tmp-' + process.pid + '-' + random(4).toString('hex');
    try {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, JSON.stringify(o, null, 2) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, pfad);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch (e2) { /* nichts da */ }
      throw fehler('nicht_verfuegbar', 'Schreiben fehlgeschlagen');
    }
  }
  // Lesen-Ändern-Schreiben unter der gemeinsamen Dateisperre (Server und CLIs).
  function aendere(fn) {
    try {
      return mitSperre(dataDir, () => {
        const o = lese();
        if (o === null) throw fehler('nicht_verfuegbar', 'Entwürfe nicht lesbar');
        const r = fn(o);
        schreibe(o);
        return r;
      });
    } catch (e) {
      if (e.art === 'gesperrt') throw fehler('nicht_verfuegbar', 'Datenverzeichnis gesperrt', { gesperrt: true });
      throw e;
    }
  }

  // Konflikt (alt passt nicht mehr) oder Test weg -> veraltet.
  function veraltet(e) {
    try { inhalte.pruefeAenderungen(e.testId, e.aenderungen); return false; } catch (err) { return true; }
  }
  function holeOffen(id) {
    const o = lese();
    return (o && o.entwuerfe.find((x) => x.id === id && x.status === 'offen')) || null;
  }

  return {
    anlegen({ testId, aenderungen, begruendung, client }) {
      if (!istObjekt(client) || typeof client.id !== 'string' || !client.id) throw fehler('ungueltig', 'Client fehlt', { meldungen: [{ pfad: '', meldung: 'Client fehlt' }] });
      if (!Array.isArray(aenderungen) || !aenderungen.length || aenderungen.length > MAX_AENDERUNGEN) {
        throw fehler('ungueltig', 'Keine Änderungen', { meldungen: [{ pfad: '', meldung: 'Keine Änderungen' }] });
      }
      const mit = [];
      const unbekanntePfade = [];
      for (const a of aenderungen) {
        // Veröffentlichen/Zurückziehen ist nie Sache der KI, auch nicht als Vorschlag.
        if (istObjekt(a) && a.datei === 'eintrag' && a.pfad === 'sichtbar') { unbekanntePfade.push({ pfad: 'sichtbar', meldung: 'Die Veröffentlichung kann nur im Editor geändert werden' }); continue; }
        const alt = istObjekt(a) && typeof a.pfad === 'string' && typeof a.neu === 'string' ? inhalte.textAn(testId, a.datei, a.pfad) : null;
        if (alt === null) { unbekanntePfade.push({ pfad: String(istObjekt(a) ? a.pfad : ''), meldung: 'Dieses Feld ist nicht änderbar' }); continue; }
        mit.push({ datei: a.datei, pfad: a.pfad, alt, neu: a.neu });
      }
      if (unbekanntePfade.length) throw fehler('ungueltig', 'Ungültige Änderung', { meldungen: unbekanntePfade });
      const meldungen = inhalte.pruefeAenderungen(testId, mit);
      if (meldungen.length) throw fehler('ungueltig', 'Wächter', { meldungen });
      const jetztMs = +jetzt();
      const letzte = (stunden.get(client.id) || []).filter((t) => jetztMs - t < STUNDE);
      if (letzte.length >= MAX_PRO_STUNDE) throw fehler('limit', 'Zu viele Entwürfe pro Stunde');
      return aendere((o) => {
        if (o.entwuerfe.filter((e) => e.status === 'offen').length >= MAX_OFFEN) throw fehler('limit', 'Zu viele offene Entwürfe');
        const id = random(12).toString('hex');
        o.entwuerfe.push({
          id, testId, aenderungen: mit, begruendung: kuerze(begruendung, MAX_BEGRUENDUNG),
          client: { id: client.id, name: kuerze(client.name, MAX_CLIENT_NAME) },
          erstellt: jetzt().toISOString(), status: 'offen',
        });
        letzte.push(jetztMs);
        stunden.set(client.id, letzte);
        return { id };
      });
    },
    // Offene Entwürfe, älteste zuerst; veraltet = Basis hat sich seitdem geändert.
    liste() {
      const o = lese();
      if (o === null) throw fehler('nicht_verfuegbar', 'Entwürfe nicht lesbar');
      return o.entwuerfe.filter((e) => e.status === 'offen').map((e) => ({ ...e, veraltet: veraltet(e) }));
    },
    hole(id) {
      const o = lese();
      return (o && o.entwuerfe.find((e) => e.id === id)) || null;
    },
    uebernehmen(id, wer) {
      const e = holeOffen(id);
      if (!e) throw fehler('unbekannt', 'Unbekannter Entwurf');
      // Nicht unter unserer Sperre: speichere sperrt selbst (nicht wiedereintrittsfähig). Ein zweites paralleles
      // Übernehmen scheitert dort am Konflikt (alt passt nicht mehr).
      const r = inhalte.speichere(e.testId, e.aenderungen, wer);
      aendere((o) => { const x = o.entwuerfe.find((y) => y.id === id); if (x) x.status = 'uebernommen'; });
      return { nr: r.nr, zeit: r.zeit, testId: e.testId };
    },
    verwerfen(id) {
      aendere((o) => {
        const e = o.entwuerfe.find((x) => x.id === id && x.status === 'offen');
        if (!e) throw fehler('unbekannt', 'Unbekannter Entwurf');
        e.status = 'verworfen';
      });
    },
    // Löscht die offenen Entwürfe eines Clients (Zugriff entfernt) -> Anzahl.
    entferneClient(clientId) {
      return aendere((o) => {
        const vorher = o.entwuerfe.length;
        o.entwuerfe = o.entwuerfe.filter((e) => !(e.client.id === clientId && e.status === 'offen'));
        return vorher - o.entwuerfe.length;
      });
    },
  };
}

module.exports = { createEntwuerfe };
