'use strict';
// Live-Fassung der Testseiten: ersetzt in den gebauten HTML-Dateien die mit <!--g42:...--> markierten
// Bereiche durch Markup aus den wirksamen Inhalten (Basis + Overlay). Nur Seiten, die sich dadurch
// tatsächlich ändern, werden im Speicher gehalten; alles andere liefert der normale Static-Server.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Ersetzt den Bereich zwischen <!--g42:name--> und <!--/g42:name--> (Marker bleiben). null, wenn ein Marker fehlt.
function ersetze(html, name, neu) {
  const auf = `<!--g42:${name}-->`;
  const zu = `<!--/g42:${name}-->`;
  const a = html.indexOf(auf);
  if (a < 0) return null;
  const b = html.indexOf(zu, a + auf.length);
  if (b < 0) return null;
  // Funktions-Ersatz-Semantik: kein "$&"-Muster in Texten.
  return html.slice(0, a + auf.length) + neu + html.slice(b);
}

// Inhalt zwischen den Markern eines von testseite.js erzeugten Bereichs.
function innen(text, name) {
  const auf = `<!--g42:${name}-->`;
  return text.slice(auf.length, text.length - `<!--/g42:${name}-->`.length);
}

// log: optional, bekommt je Renderfehler genau eine Zeile ohne Texte.
function createSeiten({ root, inhalte, Testseite, log }) {
  const T = Testseite;
  const rootDir = path.resolve(root);
  const seiten = new Map(); // pathname -> {html, etag}

  const lies = (datei) => { try { return fs.readFileSync(path.join(rootDir, datei), 'utf8'); } catch (e) { return null; } };
  const etagVon = (html) => '"' + crypto.createHash('sha1').update(html).digest('hex').slice(0, 20) + '"';

  function ablegen(pathname, original, html, type) {
    if (html === null || html === original) seiten.delete(pathname);
    else seiten.set(pathname, { html, etag: etagVon(html), type });
  }

  function testSeite(id) {
    const pathname = '/' + id + '.html';
    const original = lies(id + '.html');
    if (original === null) { seiten.delete(pathname); return true; }
    const w = inhalte.wirksam(id);
    const testsCfg = inhalte.testsCfg();
    let html = nurNoindex(original, w.eintrag.sichtbar !== true);
    html = ersetze(html, 'kopf', T.kopf(w.eintrag));
    if (html !== null) html = ersetze(html, 'test', innen(T.sektionen(w.eintrag, w.daten, testsCfg), 'test'));
    if (html !== null) html = ersetze(html, 'daten', innen(T.datenSkript(w.daten), 'daten'));
    ablegen(pathname, original, html);
    return html !== null; // null: Marker fehlt, die Seite bleibt Image-Stand
  }

  // Veröffentlicht = ohne <meta name="robots" content="noindex, nofollow">, zurückgezogen = mit.
  function nurNoindex(html, noindex) {
    const meta = '<meta name="robots" content="noindex, nofollow">';
    const hat = html.includes(meta);
    if (noindex && !hat && html.includes('</head>')) return html.replace('</head>', () => meta + '\n</head>');
    if (!noindex && hat) return html.replace(meta + '\n', () => '').replace(meta, () => '');
    return html;
  }

  // sitemap.xml: veröffentlichte Tests drin, zurückgezogene raus (Basis ist die gebaute Datei).
  function sitemap() {
    const original = lies('sitemap.xml');
    if (original === null) { seiten.delete('/sitemap.xml'); return true; }
    const erste = /<loc>([^<]*)<\/loc>/.exec(original);
    if (!erste) return true;
    const basis = erste[1].replace(/\/[^/]*$/, '');
    const heute = new Date().toISOString().slice(0, 10);
    let xml = original;
    for (const e of inhalte.testsCfg().eintraege || []) {
      if (!e || !e.id || !e.daten) continue;
      const loc = `${basis}/${e.id}.html`;
      const eintrag = `<url><loc>${loc}</loc>`;
      const drin = xml.includes(eintrag);
      if (e.sichtbar === true && !drin) xml = xml.replace('</urlset>', () => `<url><loc>${loc}</loc><lastmod>${heute}</lastmod></url></urlset>`);
      if (e.sichtbar !== true && drin) xml = xml.replace(new RegExp('<url><loc>' + loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc>[^]*?</url>'), () => '');
    }
    ablegen('/sitemap.xml', original, xml, 'application/xml; charset=utf-8');
    return true;
  }

  // methodik.html: Tabelle der veröffentlichten Tests
  function methodik() {
    const original = lies('methodik.html');
    if (original === null) { seiten.delete('/methodik.html'); return true; }
    const zeilen = (inhalte.testsCfg().eintraege || []).filter((e) => e && e.id && e.daten && e.titel && e.sichtbar === true)
      .map((e) => T.methodikZeile(e, inhalte.wirksam(e.id).daten, e.id + '.html')).join('');
    const html = ersetze(original, 'methodik', zeilen);
    ablegen('/methodik.html', original, html);
    return html !== null;
  }

  function uebersicht() {
    const original = lies('selbsttests.html');
    if (original === null) { seiten.delete('/selbsttests.html'); return true; }
    const eintraege = (inhalte.testsCfg().eintraege || []).filter((e) => e && e.id && e.daten && e.titel && e.sichtbar === true);
    const karten = eintraege.map((e) => T.kachel(e, e.id + '.html')).join('');
    const html = ersetze(original, 'kacheln', karten);
    ablegen('/selbsttests.html', original, html);
    return html !== null;
  }

  // true, wenn alle betroffenen Seiten gerendert werden konnten (sonst zeigt die öffentliche Seite den Image-Stand).
  function aktualisiere(testId) {
    if (!inhalte) { seiten.clear(); return true; }
    const ids = testId ? [testId] : inhalte.liste().map((t) => t.id);
    let ok = true;
    const fehl = (name) => { ok = false; if (log) log(`seiten: Rendern fehlgeschlagen (${name})`); };
    for (const id of ids) {
      try { if (!testSeite(id)) fehl(id); } catch (e) { seiten.delete('/' + id + '.html'); fehl(id); }
    }
    try { if (!uebersicht()) fehl('selbsttests'); } catch (e) { seiten.delete('/selbsttests.html'); fehl('selbsttests'); }
    try { if (!sitemap()) fehl('sitemap'); } catch (e) { seiten.delete('/sitemap.xml'); fehl('sitemap'); }
    try { if (!methodik()) fehl('methodik'); } catch (e) { seiten.delete('/methodik.html'); fehl('methodik'); }
    return ok;
  }

  aktualisiere();
  return { aktualisiere, seite: (pathname) => seiten.get(pathname) || null };
}

module.exports = { createSeiten };
