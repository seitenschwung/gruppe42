(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Testseite = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Markup der Testseiten: wird vom Build (Node) und vom Editor (Browser, Live-Vorschau) genutzt.
  // Keine Node-APIs, keine Abhängigkeit von build.js: alles kommt über Parameter.

  function esc(wert) {
    return String(wert ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const betont = (text) => esc(text || '').replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Entspricht seitenkopf(titel, motto, intro, null, true) im Build.
  function kopf(e) {
    const titel = e.titel;
    return `<section class="seitenkopf seitenkopf-kompakt">
  <div class="container">
    <nav class="brotkrumen" aria-label="Brotkrumen"><ol><li><a href="./">Start</a></li><li aria-current="page">${esc(titel)}</li></ol></nav>
    <div class="seitenkopf-inhalt">
      <div class="seitenkopf-text">
        <p class="kicker">${esc(titel)}</p>
        <h1>${betont(e.motto || titel)}</h1>
        ${e.intro ? `<p>${esc(e.intro)}</p>` : ''}
      </div>
      
    </div>
  </div>
</section>`;
  }

  // Test- und Ergebnisabschnitt plus Daten-Skript. `zwischen` (z. B. kontaktband()) steht
  // zwischen Ergebnisabschnitt und Skript, genau wie auf der gebauten Seite.
  // Marker <!--g42:...--> begrenzen die Bereiche, die der Server (server/seiten.js) mit Live-Texten neu erzeugt.
  // Drama-Dreieck (daten.typ "drama", Version 2.0): Lebensbereich wählen, 30 Aussagen in 6 Schritten, freiwillig drei Szenen
  // und eine Selbsteinschätzung, Ergebnis als Dreieck mit Rollenkarten, freiwillige Vertiefung. Fragen, Schritte und Ergebnis
  // erzeugt js/drama.js; hier nur das Gerüst, die Bereichsauswahl und die festen Texte aus der Test-JSON.
  function dramaSektionen(cfg, daten, testsCfg) {
    const entwurf = cfg.sichtbar !== true;
    const cta = daten.cta || {};
    return `<!--g42:test--><section class="abschnitt test" id="test" aria-label="${esc(cfg.titel)}">
  <div class="container">
    <noscript><p class="shop-hinweis">Für den Test wird JavaScript benötigt. Ihre Antworten verlassen dabei nie Ihren Browser.</p></noscript>
    ${entwurf ? '<p class="shop-hinweis">Entwurf: Dieser Test ist noch nicht freigegeben (nicht im Menü, nicht indexierbar).</p>' : ''}
    <div class="test-karte" data-test>
      <div data-schritt="intro">
        <h2 class="test-titel">${esc(daten.title)}</h2>
        ${daten.subtitle ? `<p class="test-lead">${esc(daten.subtitle)}</p>` : ''}
        ${(daten.intro || []).map((t) => `<p>${esc(t)}</p>`).join('\n        ')}
        <p class="shop-hinweis" role="note">${esc(daten.notice)}</p>
        <fieldset class="drama-bereiche" data-bereiche>
          <legend>Wo möchten Sie genauer hinschauen?</legend>
          <p class="test-note">Wählen Sie einen Bereich aus. Sie können den Test später für einen anderen Bereich wiederholen.</p>
          <div class="test-optionen">${(daten.areas || []).map((b, i) => `
            <label class="test-option"><input type="radio" name="bereich" value="${i}"><span>${esc(b)}</span></label>`).join('')}
          </div>
          <p class="test-fehler" role="alert" data-bereich-fehler hidden>Bitte wählen Sie einen Bereich.</p>
        </fieldset>
        <p class="test-note">${esc(daten.prompt)}</p>
        <h3 class="test-untertitel">Ihre Antworten</h3>
        <p class="test-note">${esc(daten.privacy)}${testsCfg.methodik ? ' <a href="methodik.html">So entstehen unsere Tests</a>' : ''}</p>
        <button class="knopf knopf-dunkel" type="button" data-start hidden>Test starten</button>
      </div>
      <div data-schritt="frage" hidden>
        <div class="test-kopf">
          <h2 class="test-zaehler" tabindex="-1" data-ueberschrift aria-live="polite"></h2>
          <div class="test-balken" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0" data-balken><span></span></div>
        </div>
        <p class="drama-bereich-zeile" data-bereich-zeile></p>
        <p class="test-note" data-kontext></p>
        <div data-fragen></div>
        <div class="test-aktionen">
          <button class="knopf knopf-rand" type="button" data-zurueck>Zurück</button>
          <button class="knopf knopf-rand" type="button" data-zum-ergebnis hidden>Zurück zum Ergebnis</button>
          <button class="knopf knopf-dunkel" type="button" data-weiter>Weiter</button>
        </div>
      </div>
      <div data-schritt="impulse" hidden></div>
    </div>
  </div>
</section>
<section class="sand abschnitt test-ergebnis" id="ergebnis" aria-labelledby="ergebnis-titel" data-ergebnis hidden>
  <div class="container">
    <p class="kicker" data-bereich-anzeige></p>
    <h2 class="titel" id="ergebnis-titel" tabindex="-1">Ihr persönliches Drama-Dreieck</h2>
    <p class="test-lead" data-intro>${esc(daten.lead)}</p>
    <div data-ergebnisinhalt></div>
    ${cta.titel ? `<div class="drama-cta" data-cta hidden>
      <h3>${esc(cta.titel)}</h3>
      <p>${esc(cta.text)}</p>
      ${cta.knopf ? `<a class="knopf knopf-honig" href="./#leistungen">${esc(cta.knopf)}</a>` : ''}
    </div>` : ''}
    <p class="shop-hinweis" role="note" data-note>${esc(daten.notice)}</p>
    <div class="knoepfe test-ende">
      <button class="knopf knopf-dunkel" type="button" data-vertiefen>Rollenwechsel und Stärken erkunden</button>
      <button class="knopf knopf-rand" type="button" data-anderer>Anderen Bereich testen</button>
      <button class="knopf knopf-rand" type="button" data-aendern>Antworten ändern</button>
      <button class="knopf knopf-rand" type="button" data-druck>Als PDF sichern</button>
      <button class="knopf knopf-rand" type="button" data-karte>Karte speichern</button>
      <button class="knopf knopf-rand" type="button" data-neu>Alles löschen</button>
    </div>
    <p class="test-note" role="status" data-druck-status></p>
    <div class="test-bestaetigung" role="alertdialog" aria-labelledby="bestaetigung-text" data-bestaetigung hidden>
      <p id="bestaetigung-text" tabindex="-1" data-bestaetigung-text>Alle Bereiche, Antworten und Auswertungen löschen?</p>
      <div class="knoepfe">
        <button class="knopf knopf-dunkel" type="button" data-ja-neu>Ja, alles löschen</button>
        <button class="knopf knopf-rand" type="button" data-abbrechen>Abbrechen</button>
      </div>
    </div>
  </div>
</section><!--/g42:test-->`;
  }

  function sektionen(cfg, daten, testsCfg) {
    if (daten.typ === 'drama') return dramaSektionen(cfg, daten, testsCfg);
    const titel = cfg.titel;
    const entwurf = cfg.sichtbar !== true;
    const r = daten.result;
    const dauer = cfg.kurz ? esc(cfg.kurz) : `${daten.questions.length} Aussagen`;
    return `<!--g42:test--><section class="abschnitt test" id="test" aria-label="${esc(titel)}">
  <div class="container">
    <noscript><p class="shop-hinweis">Für den Test wird JavaScript benötigt. Deine Antworten verlassen dabei nie deinen Browser.</p></noscript>
    ${entwurf ? '<p class="shop-hinweis">Entwurf: Dieser Test ist noch nicht freigegeben (nicht im Menü, nicht indexierbar).</p>' : ''}
    <div class="test-karte" data-test>
      <div data-schritt="intro">
        <p class="kicker">Vorab</p>
        <h2 class="test-titel">So funktioniert es</h2>
        <ul class="test-hinweise">
          <li><strong>${dauer}.</strong> Antworte spontan und denke an deinen Alltag.</li>
          <li><strong>Keine richtigen oder falschen Antworten.</strong> Am Ende erhältst du eine Auswertung mit Impulsen.</li>
          <li><strong>Privat:</strong> ${esc(testsCfg.datenschutz || 'Deine Antworten werden nur in deinem Browser verarbeitet und nicht gespeichert.')}</li>
        </ul>
        <p class="test-note">${esc(daten.status || '')}. Kein Diagnoseinstrument.${testsCfg.methodik ? ' <a href="methodik.html">So entstehen unsere Tests</a>' : ''}</p>
        <button class="knopf knopf-dunkel" type="button" data-start hidden>Test starten</button>
      </div>
      <div data-schritt="frage" hidden>
        <div class="test-kopf">
          <p class="test-zaehler" data-zaehler aria-live="polite"></p>
          <div class="test-balken" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="${daten.questions.length}" aria-valuenow="0" data-balken><span></span></div>
        </div>
        <fieldset class="test-frage">
          <legend tabindex="-1" data-frage></legend>
          <div class="test-optionen" data-optionen></div>
        </fieldset>
        <div class="test-aktionen">
          <button class="knopf knopf-rand" type="button" data-zurueck>Zurück</button>
          <button class="knopf knopf-dunkel" type="button" data-weiter disabled>Weiter</button>
        </div>
      </div>
    </div>
  </div>
</section>
<section class="sand abschnitt test-ergebnis" id="ergebnis" aria-labelledby="ergebnis-titel" data-ergebnis hidden>
  <div class="container">
    <p class="kicker" data-kicker>${esc(r.kicker || 'Dein Ergebnis')}</p>
    <h2 class="titel" id="ergebnis-titel" tabindex="-1">${betont(r.title || 'Dein Ergebnis')}</h2>
    <p class="test-lead" data-intro></p>
    <div class="test-stufe" data-stufe hidden></div>
    <figure class="test-chart" data-chart></figure>
    <div class="test-details" data-details></div>
    <p class="test-lead test-outro" data-outro></p>
    <p class="test-note" data-note></p>
    <div class="knoepfe test-ende">
      ${r.cta && r.cta.href ? `<a class="knopf knopf-honig" href="${esc(r.cta.href)}">${esc(r.cta.text || 'Im Erstgespräch vertiefen')}</a>` : ''}
      <button class="knopf knopf-rand" type="button" data-mail>Per E-Mail an mich senden</button>
      <button class="knopf knopf-rand" type="button" data-neu>Neu starten</button>
      <button class="knopf knopf-rand" type="button" data-druck>Als PDF speichern / drucken</button>
    </div>
  </div>
</section><!--/g42:test-->`;
  }

  function datenSkript(daten) {
    const json = JSON.stringify(daten).replace(/</g, '\\u003c');
    return `<!--g42:daten--><script type="application/json" id="antreiber-daten">${json}</script><!--/g42:daten-->`;
  }

  function abschnitte(cfg, daten, testsCfg, zwischen) {
    return `${sektionen(cfg, daten, testsCfg)}
${zwischen || ''}
${datenSkript(daten)}`;
  }

  // Karte eines Tests in der Übersicht (selbsttests.html).
  function kachel(e, href) {
    return `
      <li class="karte">
        <div class="karte-inhalt">
          ${e.kurz ? `<ul class="schlagworte"><li>${esc(e.kurz)}</li></ul>` : ''}
          <h2>${esc(e.titel)}</h2>
          ${e.beschreibung ? `<p>${esc(e.beschreibung)}</p>` : ''}
          <a class="knopf knopf-dunkel" href="${href}">Test starten<span class="sr-only">: ${esc(e.titel)}</span></a>
        </div>
      </li>`;
  }

  // Zeile der Methodik-Tabelle (methodik.html); Build und Server (Live-Fassung) nutzen dieselbe Funktion.
  function methodikZeile(e, d, href) {
    const zelle = (t) => `<td>${t}</td>`;
    const kopfZelle = `<th scope="row"><a href="${esc(href)}">${esc(e.titel)}</a></th>`;
    if (d.typ === 'drama') return `<tr>${kopfZelle}${zelle(30)}${zelle(3)}${zelle(0)}${zelle('Mittelwert je Rolle, keine Rangfolge')}</tr>`;
    const umgekehrt = d.questions.filter((q) => q.reverse).length;
    const art = d.result.kind === 'levels' ? 'Stufe nach Gesamtwert' : 'Rangfolge der Bereiche';
    return `<tr>${kopfZelle}${zelle(d.questions.length)}${zelle(d.categories.length)}${zelle(umgekehrt)}${zelle(art)}</tr>`;
  }

  return { esc, betont, methodikZeile, kopf, sektionen, datenSkript, abschnitte, kachel };
}));
