'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { berechne, vorschauAntworten, schritte, komma } = require('./drama.js');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../kunden/gruppe42/tests/drama-dreieck.json'), 'utf8'));
const alle = (wert) => Object.fromEntries(DATA.items.map((it) => [it.id, wert]));
const rolle = (w, code) => w.rollen.find((r) => r.code === code);
const ids = (items) => items.map((i) => i.id);

test('aufbau: 45 Aussagen, Kern 6 Schritte à 5, Vertiefung 6/5/4', () => {
  assert.strictEqual(DATA.items.length, 45);
  assert.deepStrictEqual(schritte(DATA, 'kern').map((s) => s.length), [5, 5, 5, 5, 5, 5]);
  assert.deepStrictEqual(schritte(DATA, 'vertiefung').map((s) => s.length), [6, 5, 4]);
  assert.deepStrictEqual(ids(schritte(DATA, 'vertiefung')[0]), [31, 32, 33, 34, 35, 36]);
  ['O', 'R', 'V'].forEach((c) => assert.strictEqual(DATA.items.filter((i) => i.id <= 30 && i.code === c).length, 10));
});

test('prueffall 1: alles 1 -> dreimal 1,00, keine hervorgehobene Aussage', () => {
  const w = berechne(DATA, alle(1));
  w.rollen.forEach((r) => { assert.strictEqual(r.mittel, 1); assert.strictEqual(r.treffer.length, 0); });
  assert.strictEqual(komma(1), '1,00');
});

test('prueffall 2: alles 5 -> dreimal 5,00, erste Treffer O 1/6, R 2/4, V 3/5', () => {
  const w = berechne(DATA, alle(5));
  assert.deepStrictEqual(w.rollen.map((r) => r.mittel), [5, 5, 5]);
  assert.deepStrictEqual(ids(rolle(w, 'O').treffer), [1, 6]);
  assert.deepStrictEqual(ids(rolle(w, 'R').treffer), [2, 4]);
  assert.deepStrictEqual(ids(rolle(w, 'V').treffer), [3, 5]);
});

test('prueffall 3: O mit sieben Dreiern und drei NA -> 3,00; weiteres NA -> nur O entfällt; alles NA -> kein Profil', () => {
  const a = alle(3);
  DATA.items.filter((i) => i.id <= 30 && i.code === 'O').slice(0, 3).forEach((i) => { a[i.id] = 'NA'; });
  let w = berechne(DATA, a);
  assert.strictEqual(rolle(w, 'O').mittel, 3);
  assert.strictEqual(rolle(w, 'O').n, 7);
  a[DATA.items.filter((i) => i.id <= 30 && i.code === 'O')[3].id] = 'NA';
  w = berechne(DATA, a);
  assert.strictEqual(rolle(w, 'O').auswertbar, false);
  assert.strictEqual(rolle(w, 'O').mittel, null);
  assert.strictEqual(rolle(w, 'R').auswertbar, true);
  assert.strictEqual(rolle(w, 'V').auswertbar, true);
  assert.strictEqual(w.keinProfil, false);
  assert.strictEqual(berechne(DATA, alle('NA')).keinProfil, true);
});

test('prueffall 4: alles 3, ID 1 auf 5 -> nur O steigt auf 3,20', () => {
  const a = alle(3);
  a[1] = 5;
  const w = berechne(DATA, a);
  assert.strictEqual(komma(rolle(w, 'O').mittel), '3,20');
  assert.strictEqual(rolle(w, 'R').mittel, 3);
  assert.strictEqual(rolle(w, 'V').mittel, 3);
});

test('prueffall 5: nur ID 31 auf 4, Rest der Vertiefung NA -> nur RO, keine Ressourcen; A 4,50; Kern unverändert', () => {
  const a = alle(3);
  DATA.items.filter((i) => i.id > 30).forEach((i) => { a[i.id] = 'NA'; });
  a[31] = 4;
  const kernVorher = JSON.stringify(berechne(DATA, a).rollen);
  let w = berechne(DATA, a);
  assert.deepStrictEqual(w.wechsel.map((i) => i.code), ['RO']);
  assert.ok(w.ressourcen.every((r) => !r.auswertbar && r.mittel === null));
  a[37] = 4; a[42] = 5;
  w = berechne(DATA, a);
  assert.strictEqual(w.ressourcen.find((r) => r.code === 'A').mittel, 4.5);
  assert.strictEqual(JSON.stringify(w.rollen), kernVorher);
});

test('fehlende Werte zählen nie als 0, NA bleibt ohne Punktwert; Rollenwechsel ohne Einschätzung', () => {
  const a = alle(null);
  assert.strictEqual(berechne(DATA, a).wechselBewertet, 0);
  assert.strictEqual(berechne(DATA, alle('NA')).wechselBewertet, 0);
  const ohne = alle(2);
  ohne[31] = 'NA';
  assert.strictEqual(berechne(DATA, ohne).wechselBewertet, 5);
});

test('Treffer: höchster Wert zuerst, bei Gleichstand kleinere ID; höchstens zwei, nur 4 oder 5', () => {
  const a = alle(2);
  a[10] = 4; a[1] = 4; a[6] = 5; a[8] = 3;
  assert.deepStrictEqual(ids(rolle(berechne(DATA, a), 'O').treffer), [6, 1]);
});

test('vorschau: alle Werte gültig, kein Wert außerhalb 1–5/NA', () => {
  const a = vorschauAntworten(DATA, '');
  assert.strictEqual(Object.keys(a).length, 45);
  Object.values(a).forEach((v) => assert.ok(v === 'NA' || (Number.isInteger(v) && v >= 1 && v <= 5)));
  assert.deepStrictEqual(Object.values(vorschauAntworten(DATA, '3')).filter((v) => v !== 3), []);
});
