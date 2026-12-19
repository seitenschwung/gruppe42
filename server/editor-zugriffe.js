'use strict';
// CLI für KI-Zugriffe (OAuth-Clients des MCP-Connectors), im Container ausführen:
//   node server/editor-zugriffe.js --liste                 listet Zugriffe (ID-Anfang, Name, seit wann, offene Entwürfe)
//   node server/editor-zugriffe.js --entfernen <ID-Anfang> entfernt den Zugriff samt Tokens und offenen Entwürfen
// Gleiche Env wie der Server: EDITOR_DATA_DIR (Standard /data/editor). Ein laufender Server bemerkt das Entfernen
// bei der nächsten Anfrage (Access-Token werden gegen die Datei geprüft).
const { createOauth } = require('./oauth');
const { createEntwuerfe } = require('./entwuerfe');
const { pfadeAusEnv } = require('./editor-api');

function fehler(text) {
  process.stderr.write('Fehler: ' + text + '\n');
  process.exit(1);
}

function main(args, env) {
  const dataDir = pfadeAusEnv(env).dataDir;
  const oauth = createOauth({ env, dataDir });
  const entwuerfe = createEntwuerfe({ dataDir, inhalte: null });
  const offene = (id) => {
    let n = 0;
    try { n = entwuerfe.liste().filter((e) => e.client.id === id).length; } catch { /* unlesbar: 0 */ }
    return n;
  };

  if (args[0] === '--liste') {
    if (args.length !== 1) fehler('--liste erwartet keine weiteren Argumente');
    const zeilen = ['KI-Zugriffe:'];
    const liste = oauth.clients();
    if (!liste.length) zeilen.push('  (keine)');
    for (const c of liste) zeilen.push(`  ${c.id.slice(0, 8)}  ${c.name}  seit ${c.erstellt}  ${offene(c.id)} offene Entwürfe`);
    process.stdout.write(zeilen.join('\n') + '\n');
    return;
  }

  if (args[0] === '--entfernen') {
    const praefix = args[1];
    if (args.length !== 2 || typeof praefix !== 'string' || !praefix) fehler('--entfernen <ID-Anfang>');
    const treffer = oauth.clients().filter((c) => c.id.startsWith(praefix));
    if (treffer.length === 0) fehler('kein Zugriff mit diesem ID-Anfang');
    if (treffer.length > 1) fehler('ID-Anfang mehrdeutig (' + treffer.length + ' Zugriffe), bitte länger angeben');
    const c = treffer[0];
    oauth.entferneClient(c.id);
    const n = entwuerfe.entferneClient(c.id);
    process.stdout.write(`Zugriff ${c.id.slice(0, 8)} (${c.name}) entfernt, ${n} offene Entwürfe gelöscht.\n`);
    return;
  }

  fehler('Aufruf: editor-zugriffe.js --liste | --entfernen <ID-Anfang>');
}

if (require.main === module) {
  try { main(process.argv.slice(2), process.env); } catch (e) { fehler(e && e.art === 'nicht_verfuegbar' ? 'Datenverzeichnis nicht lesbar oder gesperrt' : 'unerwarteter Fehler'); }
}

module.exports = { main };
