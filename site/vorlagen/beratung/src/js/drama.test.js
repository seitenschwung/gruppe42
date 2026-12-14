'use strict';
// Rechentests der Drama-Dreieck-Engine (Version 2.0). Die Prüffälle stammen aus pruefen.mjs der Auftraggeberin.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { profil, vorschauAntworten, schritte, komma, rollenFolge } = require('./drama.js');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../kunden/gruppe42/tests/drama-dreieck.json'), 'utf8'));
const fill = (v) => Object.fromEntries(DATA.items.map((x) => [x.id, v]));
const ids = (items) => items.map((i) => i.id);

test('aufbau: 45 Aussagen, Hauptteil 6 Schritte à 5, Vertiefung 6/5/4, je Rolle 10', () => {
  assert.strictEqual(new Set(DATA.items.map((x) => x.id)).size, 45);
  for (const k of 'ORV') assert.strictEqual(DATA.items.filter((x) => x.id <= 30 && x.code === k).length, 10);
  assert.deepStrictEqual(schritte(DATA, 'kern').map((s) => s.length), [5, 5, 5, 5, 5, 5]);
  assert.deepStrictEqual(schritte(DATA, 'vertiefung').map((s) => s.length), [6, 5, 4]);
  assert.deepStrictEqual(ids(schritte(DATA, 'vertiefung')[0]), [31, 32, 33, 34, 35, 36]);
  assert.strictEqual(DATA.scenes.length, 3);
});

test('profile: niedrig, gemischt, ORV, leer', () => {
  for (const [v, k] of [[1, 'low'], [3, 'mixed'], [4, 'ORV'], ['NA', 'empty']]) assert.strictEqual(profil(DATA, fill(v)).profile, k);
});

test('kombinationen: je Rollenmenge das passende Profil und passende Einschätzung', () => {
  for (const k of ['O', 'R', 'V', 'OR', 'OV', 'RV', 'ORV']) {
    const a = fill(2);
    for (const x of DATA.items) if (k.includes(x.code)) a[x.id] = 4;
    const r = profil(DATA, a, k[0]);
    assert.strictEqual(r.profile, k.length === 1 ? 'single' : k);
    assert.strictEqual(r.comparison, 'match');
    if (k.length > 1) assert.ok(DATA.profiles[r.profile], 'Profiltext fehlt: ' + r.profile);
  }
});

test('einschaetzung: unsicher/ohne -> keine Deutung, abweichend -> different, ohne Treffer -> none', () => {
  const a = fill(2);
  for (const x of DATA.items) if (x.code === 'R') a[x.id] = 4;
  assert.strictEqual(profil(DATA, a, 'O').comparison, 'different');
  assert.strictEqual(profil(DATA, a, 'multi').comparison, 'different');
  assert.strictEqual(profil(DATA, a, 'unsure').comparison, null);
  assert.strictEqual(profil(DATA, a, null).comparison, null);
  assert.strictEqual(profil(DATA, fill(3), 'O').comparison, 'none');
  assert.throws(() => profil(DATA, a, 'x'));
});

test('NA zaehlt nicht mit, mindestens 7 Zahlen je Rolle', () => {
  const a = fill(3);
  for (const id of [1, 6, 8]) a[id] = 'NA';
  assert.strictEqual(profil(DATA, a).roles.O.mean, 3);
  a[10] = 'NA';
  const r = profil(DATA, a);
  assert.strictEqual(r.profile, 'partial');
  assert.strictEqual(r.roles.O.mean, null);
  assert.strictEqual(r.roles.O.n, 6);
});

test('beispiele: absteigend nach Wert, dann nach ID, höchstens zwei', () => {
  assert.deepStrictEqual(profil(DATA, fill(5)).roles.R.examples, [2, 4]);
  const a = fill(1); a[2] = 4; a[4] = 5; a[9] = 5;
  assert.deepStrictEqual(profil(DATA, a).roles.R.examples, [4, 9]);
});

test('eingaben: fehlende oder ungueltige Antworten werfen', () => {
  const a = fill(3); a[2] = 0;
  assert.throws(() => profil(DATA, {}));
  assert.throws(() => profil(DATA, a));
  a[2] = null;
  assert.throws(() => profil(DATA, a));
});

test('vertiefung: Rollenwechsel und Staerken, Rollenwerte bleiben unveraendert', () => {
  const b = { ...fill('NA'), 31: 4, 37: 4, 42: 5 };
  const r = profil(DATA, b, null, true);
  assert.strictEqual(r.resources.A.mean, 4.5);
  assert.deepStrictEqual(r.shifts.ids, [31]);
  assert.strictEqual(r.resources.B.mean, null);
  assert.deepStrictEqual(r.roles, profil(DATA, b).roles);
  assert.strictEqual(rollenFolge(DATA, 'RO'), 'Retterrolle → Opferrolle');
});

test('anzeige: deutsches Komma mit zwei Stellen', () => {
  assert.strictEqual(komma(3.75), '3,75');
  assert.strictEqual(komma(1), '1,00');
  assert.strictEqual(komma(30 / 8), '3,75');
});

test('vorschau: gleiche Werte, NA und Zufall (nur Zahlen 1-5 oder NA)', () => {
  assert.deepStrictEqual(Object.values(vorschauAntworten(DATA, '3')), new Array(45).fill(3));
  assert.deepStrictEqual(Object.values(vorschauAntworten(DATA, 'NA')), new Array(45).fill('NA'));
  Object.values(vorschauAntworten(DATA, '')).forEach((v) => assert.ok(v === 'NA' || (Number.isInteger(v) && v >= 1 && v <= 5)));
});
