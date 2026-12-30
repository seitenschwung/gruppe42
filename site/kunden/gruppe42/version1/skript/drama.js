/* Drama-Dreieck-Test (Version 2.0) – läuft komplett im Browser, nichts wird gespeichert, gesendet oder in die URL geschrieben.
   Antworten liegen nur im Arbeitsspeicher der Seite (kein localStorage, keine Cookies, kein Netzwerk, kein Formular-Versand).
   Die Seite (lib/testseite.js) liefert Gerüst und Daten (#antreiber-daten); hier: Ablauf, Auswertung, Ergebnis, Druckansicht.
   Die reine Rechnung (profil, vorschauAntworten, schritte, rollenFolge) ist in Node testbar; im Browser entsteht keine globale Variable.
   Werte: ganze Zahlen 1–5 oder 'NA' („Nicht beurteilbar“, kein Punktwert, nie 0), null = noch offen.
   Aussagen: 1–30 Hauptteil (Code O/R/V), 31–36 Rollenwechsel (zwei Buchstaben), 37–45 Stärken (A/B/C). */
(function () {
'use strict';

var KERN = 30;                          // Aussagen im Hauptteil
var KERN_SCHRITTE = [5, 5, 5, 5, 5, 5];
var VERTIEFUNG_SCHRITTE = [6, 5, 4];    // Aussagen 31–36, 37–41, 42–45
var MIN_GUELTIG = 7;                    // Zahlen je Rolle
var MIN_STAERKE = 2;                    // Zahlen je Stärke (von drei)
var ROLLEN = ['O', 'R', 'V'];
var FARBE = { R: '#08685E', O: '#705595', V: '#A34730' };
var TEXT = {
  luecke: 'Bitte wählen Sie eine Antwort oder „Nicht beurteilbar“.',
  gruppenfrage: 'Wie oft trifft das auf Sie zu?',
  naHinweis: 'Wenn Sie keine passende Situation erlebt haben oder eine Aussage schwer einschätzen können, wählen Sie „Nicht beurteilbar“.',
  bereichFehlt: 'Bitte wählen Sie einen Bereich.',
  ersetzen: 'Für diesen Bereich gibt es schon ein Ergebnis. Wenn Sie den Test neu starten, wird es ersetzt. Klicken Sie dazu noch einmal auf „Test starten“.',
  keinProfil: 'Noch kein Profil möglich. Bitte prüfen Sie Ihre Antworten.',
  zuWenig: function (n, gesamt) { return 'Zu wenige Angaben (' + n + ' von ' + gesamt + ')'; },
  pruefen: 'Prüfen Sie selbst, was davon zu Ihnen passt.',
  beispiele: 'Diese Aussagen haben Sie häufig bejaht',
  darin: 'Was darin stecken kann',
  blindFleck: 'Ein möglicher blinder Fleck',
  satz: 'Ihr Satz zum Mitnehmen',
  impulse: 'Ihre ersten Impulse',
  wechselTitel: 'Mögliche Rollenwechsel',
  wechselFrage: 'Was war der Wendepunkt?',
  wechselKeine: 'Keine der beurteilten Abfolgen kam häufig vor.',
  wechselNA: 'Keine Abfolge beurteilt.',
  staerken: 'Was gelingt Ihnen schon?',
  uebungTitel: 'Ihre Übung für sieben Tage',
  uebungHinweis: 'Wählen Sie eine Übung. Sie wird in die Druckansicht übernommen.',
  uebungFehlt: 'Bitte wählen Sie zuerst unter „Ihre Übung für sieben Tage“ eine Übung aus.',
  vergleich: 'Lebensbereiche im Vergleich',
  vergleichHinweis: 'Die Werte zeigen Unterschiede zwischen Bereichen. Sie ergeben keine Rangfolge und keine Diagnose.',
  druckHinweis: 'Im Druckdialog „Als PDF speichern“ wählen.',
  einschaetzung: 'Ihre Einschätzung'
};

function zahl(w) { return typeof w === 'number'; }
function komma(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ','); }
function rollenName(DATA, code) { return DATA.roles[code].name; }
function rollenFolge(DATA, code) { return rollenName(DATA, code[0]) + ' → ' + rollenName(DATA, code[1]); }

// Alles Berechnete für einen Durchlauf. answers: Objekt nach ID (ganze Zahl 1–5 oder 'NA'), Hauptteil vollständig.
// guess: Schlüssel aus DATA.guess oder null. extra: Vertiefung (alle 45 Antworten) mitrechnen.
// Keine Gesamtpunktzahl, keine Rangfolge, nie ein Wert für fehlende Antworten (mean null).
function profil(DATA, answers, guess, extra) {
  guess = guess || null;
  var rows = DATA.items.filter(function (x) { return extra || x.id <= KERN; }).map(function (x) {
    var v = answers[x.id];
    if (v !== 'NA' && (!Number.isInteger(v) || v < 1 || v > 5)) throw new Error('Antwort prüfen: ' + x.id);
    return { id: x.id, code: x.code, v: v };
  }).filter(function (x) { return x.v !== 'NA'; });
  function score(code, min) {
    var a = rows.filter(function (x) { return x.code === code; }).sort(function (p, q) { return q.v - p.v || p.id - q.id; });
    var summe = a.reduce(function (s, x) { return s + x.v; }, 0);
    return {
      n: a.length,
      mean: a.length < min ? null : summe / a.length,
      examples: min === MIN_GUELTIG && a.length >= min ? a.filter(function (x) { return x.v >= 4; }).slice(0, 2).map(function (x) { return x.id; }) : []
    };
  }
  var roles = {};
  ROLLEN.forEach(function (k) { roles[k] = score(k, MIN_GUELTIG); });
  var valid = ROLLEN.filter(function (k) { return roles[k].mean !== null; });
  var hits = valid.filter(function (k) { return roles[k].mean >= 4; });
  var profile = !valid.length ? 'empty' : valid.length < 3 ? 'partial'
    : hits.length >= 2 ? hits.join('') : hits.length ? 'single'
    : ROLLEN.every(function (k) { return roles[k].mean < 3; }) ? 'low' : 'mixed';
  if (guess !== null && !Object.prototype.hasOwnProperty.call(DATA.guess, guess)) throw new Error('Einschätzung prüfen');
  var comparison = !guess || guess === 'unsure' || !valid.length ? null
    : valid.length < 3 ? 'partial' : !hits.length ? 'none'
    : (hits.indexOf(guess) >= 0 || (guess === 'multi' && hits.length >= 2)) ? 'match' : 'different';
  var result = { roles: roles, hits: hits, profile: profile, comparison: comparison };
  if (extra) {
    var shifts = rows.filter(function (x) { return x.id >= 31 && x.id <= 36; });
    result.shifts = { n: shifts.length, ids: shifts.filter(function (x) { return x.v >= 4; }).map(function (x) { return x.id; }) };
    result.resources = {};
    ['A', 'B', 'C'].forEach(function (k) { result.resources[k] = score(k, MIN_STAERKE); });
  }
  return result;
}

// Schritte als Listen von Aussagen: Hauptteil 6 × 5, Vertiefung 6 / 5 / 4
function schritte(DATA, art) {
  var items = DATA.items.filter(function (x) { return art === 'kern' ? x.id <= KERN : x.id > KERN; });
  var aus = [], pos = 0;
  (art === 'kern' ? KERN_SCHRITTE : VERTIEFUNG_SCHRITTE).forEach(function (n) { aus.push(items.slice(pos, pos + n)); pos += n; });
  return aus;
}

// Antworten für die Vorschau (Editor, Screenshots): '' zufällig (mit etwas „NA“) | '3' alle gleich. Keine Nutzerdaten.
function vorschauAntworten(DATA, spec) {
  spec = spec == null ? '' : String(spec);
  var fest = /^[1-5]$/.test(spec) ? Number(spec) : spec === 'NA' ? 'NA' : null;
  var aus = {};
  DATA.items.forEach(function (it) {
    aus[it.id] = fest !== null ? fest : (Math.random() < 0.1 ? 'NA' : 1 + Math.floor(Math.random() * 5));
  });
  return aus;
}

if (typeof document !== 'undefined') (function () {
  var d = document;
  var datenEl = d.getElementById('antreiber-daten');
  var wurzel = d.querySelector('[data-test]');
  var ergebnis = d.querySelector('[data-ergebnis]');
  if (!datenEl || !wurzel || !ergebnis) return;

  var DATA = JSON.parse(datenEl.textContent);
  var SVGNS = 'http://www.w3.org/2000/svg';
  var laeufe = {};            // Bereich (Index) -> Durchlauf, nur im Arbeitsspeicher
  var bereich = null;
  var art = 'kern', index = 0;
  var ersetzenFrei = false;
  var vergleichWahl = [null, null];
  var vergleichDruck = false;

  function q(sel, root) { return (root || d).querySelector(sel); }
  var introEl = q('[data-schritt="intro"]', wurzel);
  var frageEl = q('[data-schritt="frage"]', wurzel);
  var impulseEl = q('[data-schritt="impulse"]', wurzel);
  var startKnopf = q('[data-start]', wurzel);
  var bereichFehler = q('[data-bereich-fehler]', wurzel);
  var balken = q('[data-balken]', wurzel);
  var ueberschrift = q('[data-ueberschrift]', wurzel);
  var bereichZeile = q('[data-bereich-zeile]', wurzel);
  var kopfZeile = q('[data-kontext]', wurzel);
  var fragenEl = q('[data-fragen]', wurzel);
  var zurueck = q('[data-zurueck]', wurzel);
  var weiter = q('[data-weiter]', wurzel);
  var zumErgebnis = q('[data-zum-ergebnis]', wurzel);
  var testSektion = d.getElementById('test');
  var inhalt = q('[data-ergebnisinhalt]', ergebnis);

  function el(tag, klasse, text) {
    var e = d.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs) {
    var e = d.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function nachOben(ziel) {
    var weich = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ziel.scrollIntoView({ behavior: weich ? 'smooth' : 'auto', block: 'start' });
  }
  function imBild(ziel) {
    var kopf = d.querySelector('.kopf');
    var oben = kopf && getComputedStyle(kopf).position === 'sticky' ? kopf.offsetHeight : 0;
    var r = ziel.getBoundingClientRect();
    if (r.top < oben + 4 || r.bottom > window.innerHeight) nachOben(ziel);
  }
  function absatzMit(label, text) {
    var p = el('p');
    p.append(el('strong', null, label + ' '), d.createTextNode(text));
    return p;
  }
  function item(id) { return DATA.items.filter(function (x) { return x.id === id; })[0]; }

  function neuerLauf() {
    var a = {};
    DATA.items.forEach(function (it) { a[it.id] = null; });
    return { antworten: a, szenen: [null, null, null], einschaetzung: '', uebung: null, vertieft: false, fertig: false };
  }
  function lauf() { return laeufe[bereich]; }
  function kernFertig(l) { return DATA.items.every(function (it) { return it.id > KERN || l.antworten[it.id] != null; }); }
  function vertiefungFertig(l) { return DATA.items.every(function (it) { return it.id <= KERN || l.antworten[it.id] != null; }); }
  function berechne(l) { return profil(DATA, l.antworten, l.einschaetzung || null, l.vertieft); }
  function bereichName(b) { return DATA.areas[b]; }

  // ---- Fragebogen (Hauptteil und Vertiefung) ----
  function zeigeSchritt(fokus) {
    var liste = schritte(DATA, art), items = liste[index];
    var von = items[0].id, bis = items[items.length - 1].id;
    ueberschrift.textContent = (art === 'kern' ? '' : 'Vertiefung · ') + 'Schritt ' + (index + 1) + ' von ' + liste.length + ' · Aussagen ' + von + '–' + bis;
    bereichZeile.textContent = 'Bereich: ' + bereichName(bereich);
    kopfZeile.textContent = art === 'kern' ? DATA.prompt : 'Bleiben Sie beim selben Lebensbereich und bei den letzten drei Monaten. Wie oft erleben Sie diese Abfolgen und Stärken?';
    balken.setAttribute('aria-valuemax', String(liste.length));
    balken.setAttribute('aria-valuenow', String(index + 1));
    balken.firstElementChild.style.width = (100 * (index + 1) / liste.length) + '%';
    fragenEl.replaceChildren();
    fragenEl.append(el('p', 'test-gruppenfrage', TEXT.gruppenfrage), el('p', 'test-note', TEXT.naHinweis));
    items.forEach(function (it) { fragenEl.append(frageBlock(it)); });
    zumErgebnis.hidden = art === 'kern';
    weiter.textContent = index === liste.length - 1 ? (art === 'kern' ? 'Weiter' : 'Ergebnis ergänzen') : 'Weiter';
    if (fokus) { ueberschrift.focus({ preventScroll: true }); imBild(wurzel); }
  }

  function frageBlock(it) {
    var antworten = lauf().antworten;
    var fs = el('fieldset', 'test-frage drama-frage');
    fs.id = 'aussage-' + it.id;
    fs.append(el('legend', null, it.id + '. ' + it.text));
    var opt = el('div', 'test-optionen test-optionen-kompakt');
    Object.keys(DATA.scale).forEach(function (wert) {
      var zeile = el('label', 'test-option');
      var eingabe = d.createElement('input');
      eingabe.type = 'radio';
      eingabe.name = 'aussage-' + it.id;
      eingabe.value = wert;
      eingabe.checked = String(antworten[it.id]) === wert;
      eingabe.addEventListener('change', function () {
        antworten[it.id] = wert === 'NA' ? 'NA' : Number(wert);
        var f = fs.querySelector('.test-fehler');
        if (f) f.remove();
        fs.removeAttribute('data-offen');
      });
      zeile.append(eingabe, el('span', null, DATA.scale[wert]));
      opt.append(zeile);
    });
    fs.append(opt);
    return fs;
  }

  function weiterGehen() {
    var liste = schritte(DATA, art);
    var antworten = lauf().antworten;
    var offen = liste[index].filter(function (it) { return antworten[it.id] == null; })[0];
    if (offen) {
      var fs = d.getElementById('aussage-' + offen.id);
      if (!fs.querySelector('.test-fehler')) {
        var f = el('p', 'test-fehler', TEXT.luecke);
        f.setAttribute('role', 'alert');
        fs.append(f);
      }
      fs.setAttribute('data-offen', '');
      fs.scrollIntoView({ block: 'center', behavior: 'auto' });
      fs.querySelector('input').focus({ preventScroll: true });
      return;
    }
    if (index < liste.length - 1) { index++; zeigeSchritt(true); return; }
    if (art === 'vertiefung') { lauf().vertieft = true; zeigeErgebnis(); return; }
    if (lauf().fertig) zeigeErgebnis(); else zeigeImpulse();
  }

  // ---- Szenen und Selbsteinschätzung (freiwillig) ----
  function optionsGruppe(name, titel, optionen, gewaehlt, ueberspringenText, onWahl) {
    var fs = el('fieldset', 'test-frage drama-frage');
    fs.append(el('legend', null, titel));
    var opt = el('div', 'test-optionen');
    var alle = [{ wert: '', text: ueberspringenText }].concat(optionen.map(function (t, i) { return { wert: String(i), text: t }; }));
    alle.forEach(function (o) {
      var zeile = el('label', 'test-option');
      var eingabe = d.createElement('input');
      eingabe.type = 'radio';
      eingabe.name = name;
      eingabe.value = o.wert;
      eingabe.checked = o.wert === gewaehlt;
      eingabe.addEventListener('change', function () { onWahl(o.wert); });
      zeile.append(eingabe, el('span', null, o.text));
      opt.append(zeile);
    });
    fs.append(opt);
    return fs;
  }

  function zeigeImpulse() {
    var l = lauf();
    frageEl.hidden = true;
    impulseEl.hidden = false;
    impulseEl.replaceChildren();
    var h = el('h2', 'test-zaehler', 'Was wäre Ihr erster Impuls?');
    h.tabIndex = -1;
    impulseEl.append(h, el('p', 'drama-bereich-zeile', 'Bereich: ' + bereichName(bereich)), el('p', 'test-note', 'Freiwillig. Sie können alles überspringen.'));
    DATA.scenes.forEach(function (s, i) {
      impulseEl.append(optionsGruppe('szene-' + i, (i + 1) + '. ' + s.frage, s.optionen, l.szenen[i] == null ? '' : String(l.szenen[i]), 'Überspringen',
        function (w) { l.szenen[i] = w === '' ? null : Number(w); }));
    });
    var keys = ['O', 'R', 'V', 'multi', 'unsure'].filter(function (k) { return DATA.guess[k]; });
    impulseEl.append(optionsGruppe('einschaetzung', 'Wie schätzen Sie sich selbst ein?', keys.map(function (k) { return DATA.guess[k]; }),
      l.einschaetzung ? String(keys.indexOf(l.einschaetzung)) : '', 'Ohne Einschätzung fortfahren',
      function (w) { l.einschaetzung = w === '' ? '' : keys[Number(w)]; }));
    var akt = el('div', 'test-aktionen');
    var z = el('button', 'knopf knopf-rand', 'Zurück'); z.type = 'button';
    z.addEventListener('click', function () { impulseEl.hidden = true; frageEl.hidden = false; index = KERN_SCHRITTE.length - 1; zeigeSchritt(true); });
    var direkt = el('button', 'knopf knopf-rand', 'Direkt zum Ergebnis'); direkt.type = 'button';
    direkt.addEventListener('click', function () { l.szenen = [null, null, null]; l.einschaetzung = ''; zeigeErgebnis(); });
    var ok = el('button', 'knopf knopf-dunkel', 'Mein Ergebnis anzeigen'); ok.type = 'button';
    ok.addEventListener('click', function () { zeigeErgebnis(); });
    akt.append(z, direkt, ok);
    impulseEl.append(akt);
    h.focus({ preventScroll: true });
    imBild(wurzel);
  }

  // ---- Ergebnis ----
  function rollenText(r) {
    if (r.mean === null) return rollenName(DATA, r.code) + ' · ' + TEXT.zuWenig(r.n, 10);
    return rollenName(DATA, r.code) + ' · ' + komma(r.mean) + ' von 5 · ' + r.n + ' von 10 bewertet';
  }
  function rollenListe(p) { return ['R', 'O', 'V'].map(function (k) { return { code: k, n: p.roles[k].n, mean: p.roles[k].mean }; }); }

  function diagramm(p) {
    var fig = el('figure', 'drama-diagramm');
    var pos = { R: [180, 70], O: [66, 262], V: [294, 262] };
    var s = svg('svg', { viewBox: '0 0 360 340', 'aria-hidden': 'true', focusable: 'false', 'class': 'drama-dreieck' });
    s.append(svg('polygon', { points: [pos.R, pos.O, pos.V].map(function (x) { return x.join(','); }).join(' '), 'class': 'drama-dreieck-linie' }));
    rollenListe(p).forEach(function (r) {
      var c = pos[r.code], rad = 40, umfang = 2 * Math.PI * rad;
      var g = svg('g', { 'class': 'drama-ecke', 'data-rolle': r.code });
      g.append(svg('circle', { cx: c[0], cy: c[1], r: rad, 'class': 'drama-ring-spur' }));
      if (r.mean !== null) {
        var teil = (r.mean - 1) / 4;
        g.append(svg('circle', {
          cx: c[0], cy: c[1], r: rad, 'class': 'drama-ring', stroke: FARBE[r.code],
          'stroke-dasharray': (teil * umfang).toFixed(2) + ' ' + umfang.toFixed(2),
          transform: 'rotate(-90 ' + c[0] + ' ' + c[1] + ')'
        }));
      }
      var t = svg('text', { x: c[0], y: c[1] + 6, 'text-anchor': 'middle', 'class': 'drama-ring-zahl' });
      t.textContent = r.mean === null ? '–' : komma(r.mean);
      var n = svg('text', { x: c[0], y: c[1] + (r.code === 'R' ? -52 : 62), 'text-anchor': 'middle', 'class': 'drama-ring-name', fill: FARBE[r.code] });
      n.textContent = rollenName(DATA, r.code);
      g.append(t, n);
      g.addEventListener('click', function () { oeffneKarte(r.code); });
      s.append(g);
    });
    fig.append(s);
    var ul = el('ul', 'drama-werte');
    rollenListe(p).forEach(function (r) {
      var li = el('li');
      var punkt = el('span', 'drama-punkt'); punkt.style.background = FARBE[r.code]; punkt.setAttribute('aria-hidden', 'true');
      var a = el('a', null, rollenText({ code: r.code, n: r.n, mean: r.mean }));
      a.href = '#thema-' + r.code;
      a.addEventListener('click', function (e) { e.preventDefault(); oeffneKarte(r.code); });
      li.append(punkt, a);
      ul.append(li);
    });
    fig.append(ul);
    return fig;
  }

  function oeffneKarte(code) {
    var k = d.getElementById('thema-' + code);
    if (!k) return;
    k.open = true;
    nachOben(k);
    k.querySelector('summary').focus({ preventScroll: true });
  }

  function rollenKarte(code, p) {
    var t = DATA.roles[code], r = p.roles[code];
    var k = el('details', 'test-thema drama-karte');
    k.id = 'thema-' + code;
    k.open = p.hits.indexOf(code) >= 0 && p.profile !== 'partial';
    k.style.borderTopColor = FARBE[code];
    var sum = el('summary');
    sum.append(el('strong', null, t.name), el('span', 'drama-karte-wert', r.mean === null ? TEXT.zuWenig(r.n, 10) : komma(r.mean) + ' von 5'));
    k.append(sum);
    var koerper = el('div', 'drama-karte-text');
    koerper.append(el('p', 'drama-hinweis-pruefen', TEXT.pruefen), el('p', 'drama-zitat', t.quote), el('p', null, t.body));
    if (r.examples.length) {
      koerper.append(el('h4', null, TEXT.beispiele));
      var ul = el('ul', 'drama-aussagen');
      r.examples.forEach(function (id) { ul.append(el('li', null, item(id).text)); });
      koerper.append(ul);
    }
    koerper.append(el('h4', null, TEXT.darin), el('p', null, t.strength), el('p', null, t.want),
      el('h4', null, TEXT.blindFleck), el('p', null, t.blind), el('p', 'drama-frage-box', t.question),
      el('h4', null, TEXT.satz), el('p', 'drama-zitat', t.sentence));
    k.append(koerper);
    return k;
  }

  function einordnung(l, p) {
    var box = el('div', 'drama-einordnung');
    if (l.einschaetzung) {
      box.append(absatzMit(TEXT.einschaetzung + ':', DATA.guess[l.einschaetzung]));
      if (p.comparison) box.append(el('p', null, DATA.guessText[p.comparison]));
    }
    var pt = DATA.profiles[p.profile === 'empty' ? 'partial' : p.profile];
    box.append(el('h3', null, pt.titel), el('p', null, pt.text));
    if (p.profile === 'single') {
      var a = el('a', null, 'Zur Rollenkarte: ' + rollenName(DATA, p.hits[0]));
      a.href = '#thema-' + p.hits[0];
      a.addEventListener('click', function (e) { e.preventDefault(); oeffneKarte(p.hits[0]); });
      var absatz = el('p'); absatz.append(a); box.append(absatz);
    } else if (p.hits.length >= 2) {
      var pa = el('p', 'drama-verweise');
      p.hits.forEach(function (k) {
        var a2 = el('a', null, rollenName(DATA, k));
        a2.href = '#thema-' + k;
        a2.addEventListener('click', function (e) { e.preventDefault(); oeffneKarte(k); });
        pa.append(a2);
      });
      box.append(pa);
    }
    return box;
  }

  function szenenRueckblick(l) {
    var gewaehlt = DATA.scenes.map(function (s, i) { return { s: s, i: i }; }).filter(function (x) { return l.szenen[x.i] != null; });
    if (!gewaehlt.length) return null;
    var w = el('section', 'test-thema drama-szenen');
    w.append(el('h3', null, TEXT.impulse));
    gewaehlt.forEach(function (x) {
      var b = el('div', 'drama-szene');
      b.append(el('p', 'drama-szene-frage', x.s.frage), absatzMit('Ihre Auswahl:', x.s.optionen[l.szenen[x.i]]), el('p', null, x.s.impuls));
      w.append(b);
    });
    return w;
  }

  function vertiefung(p) {
    var w = el('section', 'test-thema drama-ergaenzung');
    w.append(el('h3', null, TEXT.wechselTitel));
    if (!p.shifts.n) w.append(el('p', null, TEXT.wechselNA));
    else if (!p.shifts.ids.length) w.append(el('p', null, TEXT.wechselKeine));
    else {
      var ul = el('ul', 'drama-aussagen');
      p.shifts.ids.forEach(function (id) {
        var it = item(id), li = el('li');
        li.append(el('span', null, it.text), el('strong', 'drama-uebergang', rollenFolge(DATA, it.code)));
        ul.append(li);
      });
      w.append(ul, el('p', null, TEXT.wechselFrage));
    }
    w.append(el('h3', null, TEXT.staerken));
    var grid = el('div', 'drama-staerken');
    ['A', 'B', 'C'].forEach(function (k) {
      var r = p.resources[k], t = DATA.resources[k];
      var c = el('div', 'drama-staerke');
      c.append(el('h4', null, t.name));
      if (r.mean === null) c.append(el('p', 'drama-hinweis', TEXT.zuWenig(r.n, 3)));
      else {
        var z = el('p', 'drama-zahlen');
        z.append(el('strong', null, komma(r.mean)), d.createTextNode(' von 5 · ' + r.n + ' von 3 bewertet'));
        c.append(z, el('p', null, t.impuls));
      }
      grid.append(c);
    });
    w.append(grid);
    return w;
  }

  function uebungen(l) {
    var w = el('section', 'test-thema drama-uebung');
    w.setAttribute('aria-labelledby', 'uebung-titel');
    var h = el('h3', null, TEXT.uebungTitel);
    h.id = 'uebung-titel';
    w.append(h, el('p', 'test-note', TEXT.uebungHinweis));
    var opt = el('div', 'test-optionen');
    ['R', 'O', 'V'].forEach(function (k) {
      var zeile = el('label', 'test-option drama-uebung-option');
      var e = d.createElement('input');
      e.type = 'radio'; e.name = 'uebung'; e.value = k; e.checked = l.uebung === k;
      e.addEventListener('change', function () { l.uebung = k; var f = q('[data-uebung-fehler]', w); if (f) f.hidden = true; });
      var span = el('span');
      span.append(el('strong', null, rollenName(DATA, k)), el('span', 'drama-uebung-text', DATA.roles[k].exercise));
      zeile.append(e, span);
      opt.append(zeile);
    });
    var f = el('p', 'test-fehler', TEXT.uebungFehlt);
    f.setAttribute('role', 'alert'); f.setAttribute('data-uebung-fehler', ''); f.hidden = true;
    w.append(opt, f);
    return w;
  }

  function fertigeBereiche() {
    return Object.keys(laeufe).map(Number).filter(function (b) { return laeufe[b].fertig; }).sort(function (a, b) { return a - b; });
  }

  function vergleich() {
    var fertig = fertigeBereiche();
    if (fertig.length < 2) return null;
    var w = el('section', 'test-thema drama-vergleich');
    var h = el('h3', null, TEXT.vergleich);
    w.append(h, el('p', 'test-note', TEXT.vergleichHinweis));
    var gueltig = function (b) { return fertig.indexOf(b) >= 0; };
    if (!gueltig(vergleichWahl[0])) vergleichWahl[0] = bereich;
    if (!gueltig(vergleichWahl[1]) || vergleichWahl[1] === vergleichWahl[0]) vergleichWahl[1] = fertig.filter(function (b) { return b !== vergleichWahl[0]; })[0];
    var wahl = el('div', 'drama-vergleich-wahl');
    var selects = [0, 1].map(function (i) {
      var lab = el('label', null, 'Bereich ' + (i + 1));
      var sel = d.createElement('select');
      fertig.forEach(function (b) {
        var o = el('option', null, bereichName(b)); o.value = String(b); o.selected = b === vergleichWahl[i]; sel.append(o);
      });
      sel.addEventListener('change', function () { vergleichWahl[i] = Number(sel.value); tabelle(); });
      lab.append(sel); wahl.append(lab);
      return sel;
    });
    var tb = el('div', 'drama-tabelle');
    var druck = el('label', 'drama-vergleich-druck');
    var cb = d.createElement('input'); cb.type = 'checkbox'; cb.checked = vergleichDruck;
    cb.addEventListener('change', function () { vergleichDruck = cb.checked; });
    druck.append(cb, el('span', null, 'Vergleich in die PDF-Datei aufnehmen'));
    function tabelle() {
      tb.replaceChildren();
      tb.append(vergleichsTabelle(vergleichWahl));
      selects.forEach(function (s, i) { s.value = String(vergleichWahl[i]); });
    }
    w.append(wahl, tb, druck);
    tabelle();
    return w;
  }
  function vergleichsTabelle(wahl) {
    var t = el('table', 'drama-vergleichstabelle');
    t.append(el('caption', 'sr-only', TEXT.vergleich));
    var kopf = el('tr'); kopf.append(el('th', null, 'Rolle'));
    wahl.forEach(function (b) { var th = el('th', null, bereichName(b)); th.scope = 'col'; kopf.append(th); });
    var thead = el('thead'); thead.append(kopf); t.append(thead);
    var tbody = el('tbody');
    var ps = wahl.map(function (b) { return berechne(laeufe[b]); });
    ['O', 'R', 'V'].forEach(function (k) {
      var tr = el('tr'); var th = el('th', null, rollenName(DATA, k)); th.scope = 'row'; tr.append(th);
      ps.forEach(function (p) {
        var r = p.roles[k];
        tr.append(el('td', null, r.mean === null ? TEXT.zuWenig(r.n, 10) : komma(r.mean) + ' von 5'));
      });
      tbody.append(tr);
    });
    t.append(tbody);
    return t;
  }

  function zeigeErgebnis() {
    var l = lauf();
    l.fertig = true;
    var p = berechne(l);
    inhalt.replaceChildren();
    q('[data-bereich-anzeige]', ergebnis).textContent = 'Bereich: ' + bereichName(bereich);
    var leer = p.profile === 'empty';
    if (leer) inhalt.append(el('p', 'drama-hinweis', TEXT.keinProfil));
    else {
      inhalt.append(diagramm(p), einordnung(l, p));
      var karten = el('div', 'test-details');
      ['O', 'R', 'V'].forEach(function (k) { karten.append(rollenKarte(k, p)); });
      inhalt.append(karten);
      var sz = szenenRueckblick(l);
      if (sz) inhalt.append(sz);
      if (l.vertieft) inhalt.append(vertiefung(p));
      inhalt.append(uebungen(l));
      var v = vergleich();
      if (v) inhalt.append(v);
    }
    var cta = q('[data-cta]', ergebnis);
    if (cta) cta.hidden = leer;
    q('[data-note]', ergebnis).hidden = leer;
    q('[data-intro]', ergebnis).hidden = leer;
    ['[data-vertiefen]', '[data-druck]', '[data-karte]'].forEach(function (s) { q(s, ergebnis).hidden = leer; });
    q('[data-anderer]', ergebnis).hidden = false;
    q('[data-vertiefen]', ergebnis).textContent = l.vertieft ? 'Vertiefung bearbeiten' : 'Rollenwechsel und Stärken erkunden';
    q('[data-bestaetigung]', ergebnis).hidden = true;
    impulseEl.hidden = true;
    testSektion.hidden = true;
    ergebnis.hidden = false;
    q('#ergebnis-titel', ergebnis).focus({ preventScroll: true });
    nachOben(ergebnis);
  }

  function zumTest(neueArt, neuerIndex) {
    art = neueArt;
    index = neuerIndex;
    ergebnis.hidden = true;
    testSektion.hidden = false;
    introEl.hidden = true;
    impulseEl.hidden = true;
    frageEl.hidden = false;
    zeigeSchritt(true);
    nachOben(wurzel);
  }

  function zeigeIntro() {
    ergebnis.hidden = true;
    testSektion.hidden = false;
    frageEl.hidden = true;
    impulseEl.hidden = true;
    introEl.hidden = false;
    ersetzenFrei = false;
    startKnopf.textContent = 'Test starten';
    bereichFehler.hidden = true;
    var radios = wurzel.querySelectorAll('input[name="bereich"]');
    for (var i = 0; i < radios.length; i++) radios[i].checked = String(radios[i].value) === String(bereich);
    nachOben(wurzel);
  }

  // ---- Druckansicht (lokal, ohne Buttons, IDs und Rohantworten) ----
  function druckBlock(klasse) {
    var alt = d.querySelector('.drama-druck');
    if (alt) alt.remove();
    var b = el('div', 'drama-druck ' + klasse);
    d.body.append(b);
    return b;
  }
  function drucke(b) {
    q('[data-druck-status]', ergebnis).textContent = TEXT.druckHinweis;
    d.body.classList.add('drama-druckt');
    window.addEventListener('afterprint', function weg() {
      window.removeEventListener('afterprint', weg);
      d.body.classList.remove('drama-druckt');
      var x = d.querySelector('.drama-druck'); if (x) x.remove();
    });
    window.setTimeout(function () { window.print(); }, 60);
    return b;
  }
  function druckProfil() {
    var l = lauf(), p = berechne(l);
    var b = druckBlock('drama-druck-profil');
    b.append(el('h1', null, DATA.title), el('p', null, 'Bereich: ' + bereichName(bereich)));
    var ul = el('ul');
    rollenListe(p).forEach(function (r) { ul.append(el('li', null, rollenText({ code: r.code, n: r.n, mean: r.mean }))); });
    b.append(ul, einordnung(l, p).cloneNode(true));
    var kk = ['O', 'R', 'V'].filter(function (k) { return p.hits.indexOf(k) >= 0; });
    kk.forEach(function (k) {
      var t = DATA.roles[k];
      var s = el('section'); s.append(el('h2', null, t.name), el('p', null, t.body), el('p', 'drama-zitat', t.sentence)); b.append(s);
    });
    if (l.uebung) { var u = el('section'); u.append(el('h2', null, TEXT.uebungTitel), el('p', null, rollenName(DATA, l.uebung) + ': ' + DATA.roles[l.uebung].exercise), el('p', 'drama-zitat', DATA.roles[l.uebung].sentence)); b.append(u); }
    if (l.vertieft) b.append(vertiefung(p).cloneNode(true));
    if (vergleichDruck && fertigeBereiche().length >= 2) {
      var v = el('section'); v.append(el('h2', null, TEXT.vergleich), vergleichsTabelle(vergleichWahl)); b.append(v);
    }
    b.append(el('p', 'drama-druck-hinweis', DATA.notice));
    return drucke(b);
  }
  function druckKarte() {
    var l = lauf();
    var b = druckBlock('drama-druck-karte');
    var t = DATA.roles[l.uebung];
    b.append(el('h1', null, TEXT.satz), el('p', 'drama-zitat drama-druck-satz', t.sentence), el('h2', null, TEXT.uebungTitel), el('p', null, t.exercise));
    return drucke(b);
  }

  // ---- Bedienung ----
  startKnopf.hidden = false;
  startKnopf.addEventListener('click', function () {
    var gew = wurzel.querySelector('input[name="bereich"]:checked');
    if (!gew) {
      bereichFehler.hidden = false;
      wurzel.querySelector('input[name="bereich"]').focus();
      return;
    }
    var b = Number(gew.value);
    if (laeufe[b] && laeufe[b].fertig && !ersetzenFrei) {
      ersetzenFrei = true;
      bereichFehler.textContent = TEXT.ersetzen;
      bereichFehler.hidden = false;
      startKnopf.textContent = 'Ergebnis ersetzen und neu starten';
      return;
    }
    if (!laeufe[b] || laeufe[b].fertig) laeufe[b] = neuerLauf();
    bereich = b;
    ersetzenFrei = false;
    bereichFehler.textContent = TEXT.bereichFehlt;
    bereichFehler.hidden = true;
    startKnopf.textContent = 'Test starten';
    zumTest('kern', 0);
  });
  var radiosBereich = wurzel.querySelectorAll('input[name="bereich"]');
  for (var ri = 0; ri < radiosBereich.length; ri++) radiosBereich[ri].addEventListener('change', function () {
    ersetzenFrei = false; bereichFehler.textContent = TEXT.bereichFehlt; bereichFehler.hidden = true; startKnopf.textContent = 'Test starten';
  });
  weiter.addEventListener('click', weiterGehen);
  zurueck.addEventListener('click', function () {
    if (index > 0) { index--; zeigeSchritt(true); return; }
    if (art === 'vertiefung') zeigeErgebnis(); else zeigeIntro();
  });
  zumErgebnis.addEventListener('click', function () { zeigeErgebnis(); });
  q('[data-aendern]', ergebnis).addEventListener('click', function () { zumTest('kern', 0); });
  q('[data-vertiefen]', ergebnis).addEventListener('click', function () { zumTest('vertiefung', 0); });
  q('[data-anderer]', ergebnis).addEventListener('click', function () { bereich = null; zeigeIntro(); });
  var bestaetigung = q('[data-bestaetigung]', ergebnis);
  q('[data-neu]', ergebnis).addEventListener('click', function () {
    bestaetigung.hidden = false;
    q('[data-bestaetigung-text]', ergebnis).focus({ preventScroll: true });
  });
  q('[data-abbrechen]', ergebnis).addEventListener('click', function () {
    bestaetigung.hidden = true;
    q('[data-neu]', ergebnis).focus({ preventScroll: true });
  });
  q('[data-ja-neu]', ergebnis).addEventListener('click', function () {
    laeufe = {}; bereich = null; art = 'kern'; index = 0; vergleichWahl = [null, null]; vergleichDruck = false;
    bestaetigung.hidden = true;
    zeigeIntro();
  });
  q('[data-druck]', ergebnis).addEventListener('click', function () { druckProfil(); });
  q('[data-karte]', ergebnis).addEventListener('click', function () {
    if (!lauf().uebung) {
      var f = q('[data-uebung-fehler]', ergebnis);
      if (f) { f.hidden = false; nachOben(f.closest('.drama-uebung')); }
      return;
    }
    druckKarte();
  });

  // Vorschau der Auswertung ohne Test (Editor, Screenshots): data-vorschau oder ?vorschau – nur Zahlen/NA, keine Nutzerdaten
  var vorschau = wurzel.getAttribute('data-vorschau');
  if (vorschau === null) vorschau = new URLSearchParams(location.search).get('vorschau');
  if (vorschau !== null) {
    bereich = 0;
    laeufe[0] = neuerLauf();
    laeufe[0].antworten = vorschauAntworten(DATA, vorschau);
    laeufe[0].szenen = DATA.scenes.map(function (s, i) { return i % s.optionen.length; });
    laeufe[0].einschaetzung = 'multi';
    laeufe[0].vertieft = true;
    zeigeErgebnis();
  }
})();

if (typeof module === 'object' && module.exports) module.exports = { profil: profil, vorschauAntworten: vorschauAntworten, schritte: schritte, komma: komma, rollenFolge: rollenFolge };
})();
