# MCP-Connector für Test-Texte: Entwürfe per KI, Veröffentlichen im Editor

Baut auf dem Test-Editor auf (`2026-11-22-test-editor-live-design.md`: Wächter, Overlay `inhalte.js`, Passkey-Login, Verlauf).

## Absicht
Ingrid Nirnberger soll ihre eigene KI (Claude, ChatGPT o. ä.) als Connector an die Seite hängen und Testtexte per Chat formulieren, kürzen
und überarbeiten lassen. Die KI **legt nur Entwürfe an**. Veröffentlicht wird weiter ausschließlich im `/editor/` mit Passkey und Vorschau.
Entscheidung des Owners: OAuth (widerrufbar pro Gerät/Client), kein statischer Token.

## Ziele
- Standard-MCP-Server (Streamable HTTP) unter `/mcp`, einbindbar als „eigener Connector“ per URL.
- OAuth 2.1: Authorization Code + PKCE (S256), dynamische Client-Registrierung, Metadaten nach RFC 9728 / RFC 8414.
- Freigabe im Browser mit dem vorhandenen Passkey-Login; ein Scope: `entwuerfe`.
- Entwürfe laufen durch denselben Wächter wie normale Änderungen (Felder, Grenzen, Struktur-Abdruck).
- Im Editor: Bereich „Vorschläge der KI“ mit Diff und Vorschau, Übernehmen oder Verwerfen.
- Zugriffe sind widerrufbar (CLI) und protokolliert (ohne Textinhalte).

## Nicht-Ziele
- Veröffentlichen, Rückgängig oder Löschen durch die KI.
- Strukturänderungen (Fragen, Kategorien, `reverse`, neue Seiten, Layout, Menü): bleiben PR und Review.
- Schreibzugriff auf `name`/`titel` (wie im Editor nicht live).
- Mehrere Nutzerkonten oder Rollen.

## Anti-Ziele
- Ein MCP-Token, das live schreiben kann (auch nicht versehentlich über einen Fehler im Scope-Check).
- Geheimnisse in Logs oder URLs (Codes, Tokens, Textinhalte).
- npm-Abhängigkeiten (Projekt ist abhängigkeitsfrei): kein MCP-SDK.
- Image startet ohne Env/Volume nicht mehr: ohne Konfiguration `/mcp`, `/oauth/*` und `.well-known` -> 503/404 wie beim Editor.

## Ansätze
1. **Entwürfe + Freigabe im Editor (gewählt).** KI schreibt Entwurf, Mensch veröffentlicht. Mehr UI-Arbeit, aber nur so ist Prompt Injection durch fremde Inhalte (Mails, Dokumente, Webseiten, die die KI liest) nicht live wirksam.
2. KI veröffentlicht direkt (Scope `live`). Verworfen: zu riskant.
3. Statischer Bearer-Token. Verworfen: nicht pro Client widerrufbar, vom Owner abgelehnt.

## Eigene Entscheidungen (korrigierbar)
- Eigene minimale JSON-RPC-Schicht, nur POST, JSON-Antworten (kein SSE), `GET /mcp` -> 405. Protokollversion `2025-06-18` und neuer, `initialize`, `tools/list`, `tools/call`, `ping`.
- Tokens: Access 1 h, Refresh 30 Tage mit Rotation; Auth-Code 60 s, einmalig. Nur SHA-256-Hashes im Speicher.
- Persistenz in `$EDITOR_DATA_DIR/oauth.json` (Clients, Refresh-Token-Hashes, Zustimmungen) und `entwuerfe.json`, beide atomar geschrieben (`datei-sperre.js`). Access-Tokens nur im Speicher.
- `redirect_uri` bei Registrierung: nur `https://` (plus `http://localhost` für Tests). Kein Wildcard. Bei der Freigabe wird der Client-Name als „vom Client angegeben“ gezeigt.
- Rate-Limit je IP wie beim Editor; zusätzlich max. 20 offene Entwürfe und 20 Aufrufe `entwurf_anlegen` pro Stunde und Client.

## Design

### Module (alle unter `server/`)
- `oauth.js`: Metadaten, `/oauth/register`, `/oauth/authorize` (GET Seite, POST Entscheidung), `/oauth/token` (authorization_code, refresh_token), `/oauth/widerrufen`. Prüft PKCE, `redirect_uri` exakt, `resource`, Scope.
- `mcp.js`: `/mcp`. Bearer prüfen -> Tools. Tools: `tests_auflisten`, `regeln_lesen`, `text_lesen(testId, pfad?)`, `entwurf_anlegen(testId, aenderungen[{datei,pfad,neu}], begruendung?)`, `entwuerfe_auflisten`, `verlauf(testId)`. Ausgaben sind Text/JSON; `alt` setzt der Server aus dem wirksamen Stand.
- `entwuerfe.js`: Speicher `{id, testId, aenderungen[{datei,pfad,alt,neu}], begruendung, client, erstellt, status}`. Probelauf-Prüfung über neue Funktion `inhalte.pruefeAenderungen(testId, aenderungen)` (wie `speichere`, ohne zu schreiben).
- Editor-API (Sitzung + Origin wie bisher): `GET /api/editor/entwuerfe`, `POST /api/editor/entwurf-uebernehmen {id}`, `POST /api/editor/entwurf-verwerfen {id}`. Übernehmen ruft `inhalte.speichere` (prüft `alt` -> 409 bei Konflikt), dann `seiten.aktualisiere` und Meldung, `wer` = „Ingrid (Vorschlag von KI-Client X)“.
- UI: `src/js/editor*.js` Bereich „Vorschläge der KI“ (Diff, Vorschau mit vorhandener `vorschau`-Logik, Übernehmen/Verwerfen). Alle Texte aus Entwürfen nur als Textknoten.
- CLI `editor-zugriffe.js`: `--liste`, `--entfernen <client-id>` (löscht Client, Tokens, offene Entwürfe des Clients).

### Ablauf
1. Ingrid trägt `https://gruppe42.seitenschwung.com/mcp` als Connector ein. Der Client findet die Metadaten, registriert sich, öffnet `/oauth/authorize`.
2. Ohne Editor-Sitzung: Weiterleitung zum Passkey-Login und zurück. Dann Freigabeseite: „<Client> darf Entwürfe für Testtexte anlegen. Veröffentlichen darf er nicht.“ [Erlauben] [Abbrechen].
3. Die KI ruft Tools auf. `entwurf_anlegen` prüft (Wächter), speichert, antwortet mit Entwurfs-ID und Hinweis „im Editor prüfen und veröffentlichen“.
4. Ingrid öffnet den Editor, sieht den Vorschlag, schaut die Vorschau an, übernimmt oder verwirft.

### Sicherheit
- Scope-Prüfung zentral: MCP-Tokens erreichen nie `/api/editor/*`. Editor-Sitzungen erreichen nie `/mcp`. Eigener Cookie/Header-Pfad, keine gemeinsame Auth-Funktion.
- Freigabeseite: strikte CSP, `X-Frame-Options: DENY`, CSRF-Token im Formular, Origin-Prüfung, `Cache-Control: no-store`.
- Refresh-Token-Rotation mit Wiederverwendungserkennung (zweite Nutzung widerruft die Kette).
- Protokollzeilen: Zeit, Client-ID, Tool, Ergebnis-Code. Keine Texte, keine Tokens, kein Query-String bei `/oauth/*`.
- Benachrichtigung `EDITOR_MELDUNG_URL` beim Anlegen eines Entwurfs („KI-Vorschlag wartet“, ohne Text).
- Entwürfe sind unveränderlich; bei geänderter Basis (`alt` passt nicht) bleibt der Entwurf sichtbar mit Hinweis „veraltet“, Übernehmen -> 409.

### Konfiguration
Keine neuen Pflicht-Env. Aktiv, wenn `EDITOR_ORIGIN`, `EDITOR_RP_ID` und das Datenverzeichnis vorhanden sind. Issuer = `EDITOR_ORIGIN`. Doku im Abschnitt „Test-Editor“ der `CLAUDE.md` und in `docs/anleitung-test-editor.md` (Connector einrichten, Zugriff entfernen).

### Tests
`oauth.test.js` (PKCE, falsche `redirect_uri`, Code-Wiederverwendung, Refresh-Rotation, Widerruf), `mcp.test.js` (Auth, Tools, Wächter lehnt ab, Rate-Limit, kein Live-Schreiben), `entwuerfe.test.js` (Übernehmen, Konflikt, Verwerfen), Erweiterungen von `editor-api.test.js` und `server.test.js` (503 ohne Konfiguration, Logzeilen ohne Geheimnisse). Browser-Test des Editor-Bereichs im CI-Umfang.

### Umsetzungsreihenfolge (je ein Commit)
1. `inhalte.pruefeAenderungen` + `entwuerfe.js` + Editor-API-Routen (ohne UI).
2. Editor-UI „Vorschläge der KI“.
3. `oauth.js` + Freigabeseite.
4. `mcp.js` + Verdrahtung in `server.js` + CLI.
5. Doku, Anleitung, `CLAUDE.md`.

## Dem Bauenden überlassen
Texte der Freigabeseite (Du/Sie: Sie, Seite folgt dem Editor-Stil), genaue Fehlermeldungen der Tools, Form des Diffs im Editor.

## Offene Risiken
- Verhalten der Clients (Claude/ChatGPT) bei Registrierung und Redirect-URIs ändert sich; Test gegen einen echten Connector erst nach Deploy möglich.
- Sessions und Access-Tokens im Speicher: Neustart = Client holt sich per Refresh-Token neue Tokens.
