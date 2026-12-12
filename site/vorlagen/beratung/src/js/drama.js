/* Drama-Dreieck-Test – läuft komplett im Browser, nichts wird gespeichert, gesendet oder in die URL geschrieben.
   Antworten liegen nur im Arbeitsspeicher der Seite (kein localStorage, keine Cookies, kein Formular, kein Netzwerk).
   Die Seite (lib/testseite.js) liefert Gerüst und Daten (#antreiber-daten); hier: Ablauf, Auswertung, Ergebnis.
   Die reine Rechnung (berechne, vorschauAntworten) ist in Node testbar; im Browser entsteht keine globale Variable.
   Werte: ganze Zahlen 1–5 oder 'NA' (bewusst „Nicht beurteilbar“, kein Punktwert, nie 0), null = noch offen. */
(function () {
'use strict';

var KERN_SCHRITTE = 6;                // je 5 Aussagen
var VERTIEFUNG_SCHRITTE = [6, 5, 4];  // Aussagen 31–36, 37–41, 42–45
var TEXT = {
  luecke: 'Bitte wählen Sie eine Antwort oder ‚Nicht beurteilbar‘.',
  gruppenfrage: 'Wie sehr traf das in dieser Situation auf Sie zu?',
  zuWenig: function (n, gesamt, min) {
    return 'Für dieses Muster liegen zu wenige Einschätzungen vor (' + n + ' von ' + gesamt + '). Für eine Auswertung brauchen wir mindestens ' + min + '.';
  },
  erkannt: 'Darin haben Sie sich besonders wiedererkannt',
  nachdenken: 'Zum Nachdenken',
  ausprobieren: 'Zum Ausprobieren',
  wechselEinleitung: 'Prüfen Sie, ob diese Abfolge für Sie passt. Was war der Wendepunkt?',
  wechselKeine: 'Sie haben keiner der beurteilten Abfolgen deutlich zugestimmt.',
  wechselNA: 'Für mögliche Rollenwechsel liegen keine Einschätzungen vor.',
  staerkenEinleitung: 'Hier sehen Sie, welche Möglichkeiten Sie in diesem Konflikt genutzt haben. Was davon möchten Sie beibehalten oder beim nächsten Mal ausprobieren?',
  staerkenZuWenig: 'Zu wenige Einschätzungen'
};

function zahl(w) { return typeof w === 'number'; }
function komma(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ','); }
function rollenName(DATA, code) { return String(DATA.roles[code][0]).split(' · ')[0]; }

// Aussagen nach Zweck: Kern (1–kern, Rolle O/R/V), Rollenwechsel (Code aus zwei Buchstaben), Ressourcen (A/B/C)
function gruppen(DATA) {
  var kern = DATA.kern || 30;
  var aus = { kern: [], wechsel: [], ressourcen: [] };
  DATA.items.forEach(function (it) {
    if (it.id <= kern) aus.kern.push(it);
    else if (it.code.length === 2) aus.wechsel.push(it);
    else aus.ressourcen.push(it);
  });
  return aus;
}

function mittelwert(items, antworten) {
  var w = items.map(function (it) { return antworten[it.id]; }).filter(zahl);
  var s = w.reduce(function (a, b) { return a + b; }, 0);
  return { n: w.length, gesamt: items.length, mittel: w.length ? s / w.length : null };
}

// Alles Berechnete in einem Objekt. Keine Gesamtpunktzahl, keine Rangfolge, nie ein Wert für fehlende Antworten.
function berechne(DATA, antworten) {
  var g = gruppen(DATA);
  var minG = typeof DATA.minGueltig === 'number' ? DATA.minGueltig : 7;
  var minR = typeof DATA.minRessource === 'number' ? DATA.minRessource : 2;
  var rollen = ['O', 'R', 'V'].map(function (code) {
    var items = g.kern.filter(function (it) { return it.code === code; });
    var m = mittelwert(items, antworten);
    var treffer = items.filter(function (it) { return zahl(antworten[it.id]) && antworten[it.id] >= 4; })
      .sort(function (a, b) { return antworten[b.id] - antworten[a.id] || a.id - b.id; })
      .slice(0, 2);
    var ok = m.n >= minG;
    return { code: code, n: m.n, gesamt: m.gesamt, mittel: ok ? m.mittel : null, auswertbar: ok, treffer: ok ? treffer : [] };
  });
  var wechsel = g.wechsel.filter(function (it) { return zahl(antworten[it.id]) && antworten[it.id] >= 4; });
  var wechselBewertet = g.wechsel.filter(function (it) { return zahl(antworten[it.id]); }).length;
  var ressourcen = ['A', 'B', 'C'].map(function (code) {
    var m = mittelwert(g.ressourcen.filter(function (it) { return it.code === code; }), antworten);
    var ok = m.n >= minR;
    return { code: code, n: m.n, gesamt: m.gesamt, mittel: ok ? m.mittel : null, auswertbar: ok };
  });
  return {
    rollen: rollen,
    keinProfil: rollen.every(function (r) { return !r.auswertbar; }),
    wechsel: wechsel, wechselBewertet: wechselBewertet,
    ressourcen: ressourcen,
    vertiefungFertig: g.wechsel.concat(g.ressourcen).every(function (it) { return antworten[it.id] != null; })
  };
}

// Schritte als Listen von Aussagen: Kern 6 × 5, Vertiefung 6 / 5 / 4
function schritte(DATA, art) {
  var g = gruppen(DATA);
  var items = art === 'kern' ? g.kern : g.wechsel.concat(g.ressourcen);
  var groessen = art === 'kern' ? [5, 5, 5, 5, 5, 5] : VERTIEFUNG_SCHRITTE;
  var aus = [], pos = 0;
  groessen.forEach(function (n) { aus.push(items.slice(pos, pos + n)); pos += n; });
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
  var antworten = {};
  DATA.items.forEach(function (it) { antworten[it.id] = null; });
  var art = 'kern', index = 0;

  function q(sel, root) { return (root || d).querySelector(sel); }
  var introEl = q('[data-schritt="intro"]', wurzel);
  var frageEl = q('[data-schritt="frage"]', wurzel);
  var startKnopf = q('[data-start]', wurzel);
  var balken = q('[data-balken]', wurzel);
  var ueberschrift = q('[data-ueberschrift]', wurzel);
  var kopfZeile = q('[data-kontext]', wurzel);
  var fragenEl = q('[data-fragen]', wurzel);
  var zurueck = q('[data-zurueck]', wurzel);
  var weiter = q('[data-weiter]', wurzel);
  var zumErgebnis = q('[data-zum-ergebnis]', wurzel);
  var testSektion = d.getElementById('test');

  function el(tag, klasse, text) {
    var e = d.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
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

  // ---- Fragebogen (Kern und Vertiefung) ----
  function zeigeSchritt(fokus) {
    var liste = schritte(DATA, art), items = liste[index];
    var von = items[0].id, bis = items[items.length - 1].id;
    var kopf = (art === 'kern' ? '' : 'Vertiefung · ') + 'Schritt ' + (index + 1) + ' von ' + liste.length + ' · Aussagen ' + von + '–' + bis;
    ueberschrift.textContent = kopf;
    kopfZeile.textContent = art === 'kern' ? '' : 'Bleiben Sie beim selben Konflikt. Denken Sie jetzt an den Verlauf. Was geschah zuerst und wie reagierten Sie danach? Verwenden Sie dieselbe Antwortskala.';
    kopfZeile.hidden = art === 'kern';
    balken.setAttribute('aria-valuemax', String(liste.length));
    balken.setAttribute('aria-valuenow', String(index + 1));
    balken.firstElementChild.style.width = (100 * (index + 1) / liste.length) + '%';
    fragenEl.replaceChildren();
    fragenEl.append(el('p', 'test-gruppenfrage', TEXT.gruppenfrage));
    items.forEach(function (it) { fragenEl.append(frageBlock(it)); });
    zumErgebnis.hidden = art === 'kern';
    weiter.textContent = index === liste.length - 1 ? (art === 'kern' ? 'Mein Ergebnis anzeigen' : 'Ergebnis ergänzen') : 'Weiter';
    zurueck.disabled = art === 'kern' && index === 0;
    if (fokus) { ueberschrift.focus({ preventScroll: true }); imBild(wurzel); }
  }

  function frageBlock(it) {
    var fs = el('fieldset', 'test-frage drama-frage');
    fs.id = 'aussage-' + it.id;
    var lg = el('legend', null, it.id + '. ' + it.text);
    fs.append(lg);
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

  function ersteLuecke(items) {
    for (var i = 0; i < items.length; i++) if (antworten[items[i].id] == null) return items[i];
    return null;
  }

  function weiterGehen() {
    var liste = schritte(DATA, art);
    var offen = ersteLuecke(liste[index]);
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
    zeigeErgebnis();
  }

  // ---- Ergebnis ----
  function skala(mittel) {
    var s = el('div', 'drama-skala');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', 'Mittelwert ' + komma(mittel) + ' auf einer Skala von 1 bis 5');
    var spur = el('div', 'drama-skala-spur');
    var marke = el('span', 'drama-skala-marke');
    marke.style.left = ((mittel - 1) / 4 * 100) + '%';
    spur.append(marke);
    var achse = el('div', 'drama-skala-achse');
    achse.setAttribute('aria-hidden', 'true');
    ['1', '2', '3', '4', '5'].forEach(function (t) { achse.append(el('span', null, t)); });
    s.append(spur, achse);
    return s;
  }
  function absatzMit(label, text) {
    var p = el('p');
    p.append(el('strong', null, label + ' '), d.createTextNode(text));
    return p;
  }

  function rollenKarte(r) {
    var t = DATA.roles[r.code];
    var art_ = el('article', 'test-thema drama-karte');
    art_.id = 'thema-' + r.code;
    art_.append(el('h3', null, t[0]));
    if (!r.auswertbar) {
      art_.append(el('p', 'drama-hinweis', TEXT.zuWenig(r.n, r.gesamt, DATA.minGueltig || 7)));
      return art_;
    }
    var p = el('p', 'drama-zahlen');
    p.append(el('strong', null, komma(r.mittel)), d.createTextNode(' von 5 · ' + r.n + ' von ' + r.gesamt + ' bewertet'));
    art_.append(p, skala(r.mittel), el('p', null, t[1]));
    if (r.treffer.length) {
      art_.append(el('h4', null, TEXT.erkannt));
      var ul = el('ul', 'drama-aussagen');
      r.treffer.forEach(function (it) { ul.append(el('li', null, it.text)); });
      art_.append(ul);
    }
    art_.append(absatzMit(TEXT.nachdenken, t[2]), absatzMit(TEXT.ausprobieren, t[3]));
    return art_;
  }

  function ergaenzung(w) {
    var wrap = el('section', 'test-thema drama-ergaenzung');
    wrap.setAttribute('aria-labelledby', 'ergaenzung-titel');
    var h = el('h3', null, 'Ergänzung: Rollenwechsel und Stärken');
    h.id = 'ergaenzung-titel';
    wrap.append(h, el('h4', null, 'Mögliche Rollenwechsel'));
    if (!w.wechselBewertet) wrap.append(el('p', null, TEXT.wechselNA));
    else if (!w.wechsel.length) wrap.append(el('p', null, TEXT.wechselKeine));
    else {
      wrap.append(el('p', null, TEXT.wechselEinleitung));
      var ul = el('ul', 'drama-aussagen');
      w.wechsel.forEach(function (it) {
        var li = el('li');
        li.append(el('span', null, it.text), el('strong', 'drama-uebergang', rollenName(DATA, it.code[0]) + ' → ' + rollenName(DATA, it.code[1])));
        ul.append(li);
      });
      wrap.append(ul);
    }
    wrap.append(el('h4', null, 'Ihre Handlungsmöglichkeiten'), el('p', null, TEXT.staerkenEinleitung));
    var grid = el('div', 'drama-staerken');
    w.ressourcen.forEach(function (r) {
      var t = DATA.resources[r.code];
      var k = el('div', 'drama-staerke');
      k.append(el('h5', null, r.code + ' · ' + t[0]));
      if (!r.auswertbar) k.append(el('p', 'drama-hinweis', TEXT.staerkenZuWenig));
      else {
        var p = el('p', 'drama-zahlen');
        p.append(el('strong', null, komma(r.mittel)), d.createTextNode(' von 5 · ' + r.n + ' von ' + r.gesamt + ' bewertet'));
        k.append(p, skala(r.mittel), el('p', null, t[1]));
      }
      grid.append(k);
    });
    wrap.append(grid);
    return wrap;
  }

  function zeigeErgebnis() {
    var w = berechne(DATA, antworten);
    var details = q('[data-details]', ergebnis);
    var intro = q('[data-intro]', ergebnis);
    details.replaceChildren();
    intro.textContent = w.keinProfil ? '' : DATA.resultIntro;
    w.rollen.forEach(function (r) { details.append(rollenKarte(r)); });
    // Ergänzung nur, wenn die Vertiefung vollständig beantwortet ist (immer neu berechnet)
    if (w.vertiefungFertig && !w.keinProfil) details.append(ergaenzung(w));
    q('[data-outro]', ergebnis).textContent = w.keinProfil ? '' : DATA.closing;
    var notiz = q('[data-note]', ergebnis);
    notiz.textContent = w.keinProfil ? '' : DATA.notice;
    notiz.hidden = w.keinProfil;
    q('[data-druck]', ergebnis).hidden = w.keinProfil;
    q('[data-vertiefen]', ergebnis).hidden = w.keinProfil;
    q('[data-vertiefen]', ergebnis).textContent = w.vertiefungFertig ? 'Vertiefung bearbeiten' : 'Rollenwechsel und Stärken erkunden';
    q('[data-bestaetigung]', ergebnis).hidden = true;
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
    frageEl.hidden = false;
    zeigeSchritt(true);
    nachOben(wurzel);
  }

  // ---- Bedienung ----
  startKnopf.hidden = false;
  startKnopf.addEventListener('click', function () { introEl.hidden = true; frageEl.hidden = false; art = 'kern'; index = 0; zeigeSchritt(true); });
  weiter.addEventListener('click', weiterGehen);
  zurueck.addEventListener('click', function () {
    if (index > 0) { index--; zeigeSchritt(true); return; }
    if (art === 'vertiefung') zeigeErgebnis();
  });
  zumErgebnis.addEventListener('click', function () { zeigeErgebnis(); });
  q('[data-aendern]', ergebnis).addEventListener('click', function () { zumTest('kern', 0); });
  q('[data-vertiefen]', ergebnis).addEventListener('click', function () { zumTest('vertiefung', 0); });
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
    DATA.items.forEach(function (it) { antworten[it.id] = null; });
    art = 'kern'; index = 0;
    bestaetigung.hidden = true;
    ergebnis.hidden = true;
    testSektion.hidden = false;
    frageEl.hidden = true;
    introEl.hidden = false;
    nachOben(wurzel);
  });
  q('[data-druck]', ergebnis).addEventListener('click', function () { window.print(); });

  // Vorschau der Auswertung ohne Test (Editor, Screenshots): data-vorschau oder ?vorschau – nur Zahlen/NA, keine Nutzerdaten
  var vorschau = wurzel.getAttribute('data-vorschau');
  if (vorschau === null) vorschau = new URLSearchParams(location.search).get('vorschau');
  if (vorschau !== null) {
    antworten = vorschauAntworten(DATA, vorschau);
    zeigeErgebnis();
  }
})();

if (typeof module === 'object' && module.exports) module.exports = { berechne: berechne, vorschauAntworten: vorschauAntworten, schritte: schritte, komma: komma };
})();
