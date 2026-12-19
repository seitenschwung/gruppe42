'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createInhalte } = require('./inhalte.js');
const { createEntwuerfe } = require('./entwuerfe.js');

const FIXTURE = path.join(__dirname, '..', 'site', 'lib', '__fixtures__');
const ID = 'antreiber-test';
const CLIENT = { id: 'client-a', name: 'Claude' };
const PFAD = 'questions[0].text';

function umgebung() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'entwuerfe-'));
  const basisDir = path.join(wurzel, 'basis');
  fs.cpSync(FIXTURE, basisDir, { recursive: true });
  const dataDir = path.join(wurzel, 'data', 'editor');
  let zeit = Date.UTC(2026, 11, 19, 10, 0, 0);
  const jetzt = () => new Date(zeit);
  const vor = (ms) => { zeit += ms; };
  const inh = createInhalte({ basisDir, dataDir, jetzt });
  const ent = createEntwuerfe({ dataDir, inhalte: inh, jetzt });
  return { inh, ent, dataDir, vor, jetzt };
}
const art = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('kein Fehler'); };
const frage0 = (inh) => inh.wirksam(ID).daten.questions[0].text;
const anlegen = (ent, neu = 'Besser formuliert', client = CLIENT) => ent.anlegen({
  testId: ID, aenderungen: [{ datei: 'test', pfad: PFAD, neu }], begruendung: 'kürzer', client,
});

test('anlegen setzt alt aus dem wirksamen Stand und ändert nichts live', () => {
  const { inh, ent } = umgebung();
  const vorher = frage0(inh);
  const { id } = anlegen(ent);
  assert.equal(frage0(inh), vorher);
  const e = ent.hole(id);
  assert.equal(e.status, 'offen');
  assert.deepEqual(e.aenderungen, [{ datei: 'test', pfad: PFAD, alt: vorher, neu: 'Besser formuliert' }]);
  assert.deepEqual(e.client, CLIENT);
  assert.equal(ent.liste().length, 1);
  assert.equal(ent.liste()[0].veraltet, false);
});

test('anlegen lehnt HTML ab (ungueltig mit Meldungen) und speichert nichts', () => {
  const { ent } = umgebung();
  const e = art(() => anlegen(ent, 'Mit <b>HTML</b>'));
  assert.equal(e.art, 'ungueltig');
  assert.equal(e.meldungen.length > 0, true);
  assert.equal(ent.liste().length, 0);
});

test('anlegen lehnt nicht änderbare Felder ab', () => {
  const { ent } = umgebung();
  const e = art(() => ent.anlegen({ testId: ID, aenderungen: [{ datei: 'test', pfad: 'id', neu: 'x' }], client: CLIENT }));
  assert.equal(e.art, 'ungueltig');
  assert.equal(art(() => ent.anlegen({ testId: 'gibt-es-nicht', aenderungen: [{ datei: 'test', pfad: PFAD, neu: 'x' }], client: CLIENT })).art, 'unbekannt');
});

test('max. 20 offene Entwürfe: der 21. wirft limit', () => {
  const { ent } = umgebung();
  for (let i = 0; i < 20; i++) anlegen(ent, 'Variante ' + i, { id: 'c' + i, name: 'C' + i });
  assert.equal(art(() => anlegen(ent, 'Variante 21', { id: 'c21', name: 'C21' })).art, 'limit');
});

test('max. 20 Entwürfe pro Stunde und Client; nach einer Stunde wieder frei', () => {
  const { ent, vor } = umgebung();
  for (let i = 0; i < 20; i++) { const { id } = anlegen(ent, 'Variante ' + i); ent.verwerfen(id); }
  assert.equal(art(() => anlegen(ent, 'zu viel')).art, 'limit');
  anlegen(ent, 'anderer Client', { id: 'client-b', name: 'B' });
  vor(61 * 60 * 1000);
  anlegen(ent, 'wieder frei');
});

test('veraltet nach Live-Änderung desselben Felds; Übernehmen -> konflikt', () => {
  const { inh, ent } = umgebung();
  const { id } = anlegen(ent);
  const alt = frage0(inh);
  inh.speichere(ID, [{ datei: 'test', pfad: PFAD, alt, neu: 'Jemand anders war schneller' }], 'Ingrid');
  assert.equal(ent.liste()[0].veraltet, true);
  assert.equal(art(() => ent.uebernehmen(id, 'Ingrid')).art, 'konflikt');
  assert.equal(frage0(inh), 'Jemand anders war schneller');
  assert.equal(ent.hole(id).status, 'offen');
});

test('uebernehmen veröffentlicht, setzt Status und entfernt aus der offenen Liste', () => {
  const { inh, ent } = umgebung();
  const { id } = anlegen(ent);
  const r = ent.uebernehmen(id, 'Ingrid (Vorschlag von KI-Client Claude)');
  assert.equal(frage0(inh), 'Besser formuliert');
  assert.equal(r.testId, ID);
  assert.equal(Number.isSafeInteger(r.nr), true);
  assert.equal(ent.hole(id).status, 'uebernommen');
  assert.equal(ent.liste().length, 0);
  assert.equal(inh.verlauf(ID)[0].wer, 'Ingrid (Vorschlag von KI-Client Claude)');
  assert.equal(art(() => ent.uebernehmen(id, 'Ingrid')).art, 'unbekannt');
});

test('verwerfen setzt Status; danach nicht mehr übernehmbar', () => {
  const { inh, ent } = umgebung();
  const vorher = frage0(inh);
  const { id } = anlegen(ent);
  ent.verwerfen(id);
  assert.equal(ent.hole(id).status, 'verworfen');
  assert.equal(art(() => ent.uebernehmen(id, 'Ingrid')).art, 'unbekannt');
  assert.equal(art(() => ent.verwerfen('gibt-es-nicht')).art, 'unbekannt');
  assert.equal(frage0(inh), vorher);
});

test('entferneClient löscht nur offene Entwürfe dieses Clients', () => {
  const { ent } = umgebung();
  anlegen(ent, 'A1');
  anlegen(ent, 'A2');
  const b = anlegen(ent, 'B1', { id: 'client-b', name: 'B' });
  assert.equal(ent.entferneClient(CLIENT.id), 2);
  assert.deepEqual(ent.liste().map((e) => e.id), [b.id]);
});

test('Entwürfe überleben einen Neustart; unlesbare Datei wird nie überschrieben', () => {
  const { inh, ent, dataDir } = umgebung();
  const { id } = anlegen(ent);
  const neu = createEntwuerfe({ dataDir, inhalte: inh });
  assert.equal(neu.hole(id).status, 'offen');
  const datei = path.join(dataDir, 'entwuerfe.json');
  fs.writeFileSync(datei, '{kaputt');
  assert.equal(art(() => anlegen(neu, 'Zweiter')).art, 'nicht_verfuegbar');
  assert.equal(fs.readFileSync(datei, 'utf8'), '{kaputt');
});

test('Entwürfe können die Veröffentlichung (sichtbar) nie ändern', () => {
  const { ent } = umgebung();
  const e = art(() => ent.anlegen({ testId: ID, aenderungen: [{ datei: 'eintrag', pfad: 'sichtbar', neu: 'nein' }], client: CLIENT }));
  assert.equal(e.art, 'ungueltig');
  assert.equal(ent.liste().length, 0);
});
