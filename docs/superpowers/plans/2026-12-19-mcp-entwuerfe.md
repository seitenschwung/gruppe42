# MCP-Entwürfe mit OAuth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ingrids KI legt über einen OAuth-geschützten MCP-Connector Entwürfe für Testtexte an; veröffentlicht wird nur im `/editor/`.

**Architecture:** Neue Server-Module `entwuerfe.js`, `oauth.js`, `mcp.js` nach dem Muster `createX({...}).routes` (wie `editor-api.js`). Entwürfe nutzen Wächter und `inhalte.js` per Probelauf. MCP-Token und Editor-Sitzung sind getrennte Auth-Pfade.

**Tech Stack:** Node ohne npm-Pakete (`node:crypto`, `node:test`), vorhandene Editor-UI (`site/vorlagen/beratung/src/js/editor*.js`).

**Spec:** `docs/superpowers/specs/2026-12-19-mcp-entwuerfe-design.md`

## Global Constraints
- Keine npm-Abhängigkeiten, kein MCP-SDK. Code und Kommentare im Stil der Nachbardateien (Deutsch).
- Scope nur `entwuerfe`; MCP-Token erreichen nie `/api/editor/*`, Editor-Sitzungen nie `/mcp`.
- Tokens: Access 1 h (nur im Speicher), Refresh 30 Tage mit Rotation, Auth-Code 60 s einmalig; nur SHA-256-Hashes gespeichert.
- `redirect_uri`: nur `https://` oder `http://localhost`, exakter Vergleich. PKCE nur S256.
- Limits: max. 20 offene Entwürfe, 20 `entwurf_anlegen` pro Stunde und Client; Rate-Limit je IP wie `editor-api.js`.
- Ohne `EDITOR_ORIGIN`/`EDITOR_RP_ID`/Datenverzeichnis: `/mcp` und `/oauth/*` -> 503, `.well-known` -> 404.
- Keine Texte, Tokens oder Codes in Logs; kein Query-String bei `/oauth/*` im Log.
- Atomar schreiben mit `datei-sperre.js`/`schreibeAtomar` wie `inhalte.js`. Dateien in `$EDITOR_DATA_DIR`: `entwuerfe.json`, `oauth.json`.
- Nach jedem Task: `node --test server/*.test.js` grün. Commit-Ende: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus
1. Entwurf mit `<`, Link oder `*` in `neu` -> wird abgelehnt, nichts gespeichert.
2. Auth-Code ein zweites Mal eingelöst -> `invalid_grant`, bereits ausgegebene Tokens des Codes werden widerrufen.
3. Entwurf, dessen Basis inzwischen live geändert wurde -> `veraltet`, Übernehmen -> 409.
4. Kaputtes JSON, unbekannte Methode, Batch oder zu großer Body auf `/mcp` -> JSON-RPC-Fehler bzw. 413, nie 500.
5. `begruendung`/Client-Name mit HTML -> erscheint im Editor und auf der Freigabeseite nur als Text.
6. Nur-Editor-Cookie auf `/mcp` und MCP-Token auf `/api/editor/stand` -> je 401.

---

### Task 1: Entwurfsspeicher und Editor-API
**Files:**
- Modify: `server/inhalte.js`, `server/editor-api.js`
- Create: `server/entwuerfe.js`, `server/entwuerfe.test.js`
- Test: `server/inhalte.test.js`, `server/editor-api.test.js`

**Interfaces:**
- Produces `inhalte.pruefeAenderungen(testId, aenderungen: {datei,pfad,alt,neu}[]) -> {pfad:string, meldung:string}[]` (leer = ok; wirft `fehler('unbekannt')` bei unbekanntem Test, `fehler('konflikt', …)` mit `pfad` wenn `alt` nicht passt; schreibt nie).
- Produces `createEntwuerfe({ dataDir, inhalte, jetzt?, random? }) -> { anlegen, liste, hole, uebernehmen, verwerfen, entferneClient }`:
  - `anlegen({ testId, aenderungen:{datei,pfad,neu}[], begruendung?:string, client:{id,name} }) -> { id }`; setzt `alt` aus `inhalte.wirksam`; wirft `fehler('ungueltig', …, {meldungen})` oder `fehler('limit', …)`.
  - `liste() -> Entwurf[]` mit `veraltet:boolean` (berechnet), `hole(id) -> Entwurf|null`.
  - `uebernehmen(id, wer) -> { nr, zeit, testId }` (ruft `inhalte.speichere`; Status `uebernommen`), `verwerfen(id) -> void`, `entferneClient(clientId) -> number`.
  - Entwurf: `{ id, testId, aenderungen[{datei,pfad,alt,neu}], begruendung, client:{id,name}, erstellt, status:'offen'|'uebernommen'|'verworfen' }`.
- Editor-Routen: `GET /api/editor/entwuerfe`, `POST /api/editor/entwurf-uebernehmen {id}`, `POST /api/editor/entwurf-verwerfen {id}`; `createEditorApi` bekommt zusätzlich `entwuerfe` (darf null sein -> Routen 503). `wer` bei Übernahme: `"<Sitzung-wer> (Vorschlag von KI-Client <name>)"`; danach `aktualisiere` + `melde` wie bei `speichern`.

- [ ] **Step 1:** Tests schreiben: `inhalte.test.js` (`pruefeAenderungen` leer bei gültig, Meldung bei `<`, `konflikt` bei falschem `alt`, schreibt nichts); `entwuerfe.test.js` (anlegen setzt `alt`; `ungueltig` bei `<b>`; 21. offener Entwurf -> `limit`; veraltet nach `inhalte.speichere`; `uebernehmen` -> 409-Fall als `konflikt`; `verwerfen`; `entferneClient`); `editor-api.test.js` (drei Routen, 401 ohne Sitzung, 404 bei unbekannter ID).
- [ ] **Step 2:** `node --test server/inhalte.test.js server/entwuerfe.test.js server/editor-api.test.js` -> FAIL.
- [ ] **Step 3:** `pruefeAenderungen` aus der vorhandenen Logik von `uebernehme` extrahieren (gemeinsamer Probelauf, kein Doppel-Code). `entwuerfe.js` mit Persistenz `entwuerfe.json` (`{version:1, entwuerfe:[]}`, atomar, bei unlesbarer Datei nie überschreiben wie beim Overlay). Stundenzähler pro Client im Speicher. Routen in `editor-api.js` über das vorhandene `route()`.
- [ ] **Step 4:** Dieselben Tests -> PASS, danach `node --test server/*.test.js`.
- [ ] **Step 5:** Commit `Entwürfe: Speicher, Probelauf und Editor-API`.

### Task 2: Editor-UI „Vorschläge der KI“
**Files:**
- Modify: `site/vorlagen/beratung/src/js/editor-api.js`, `editor.js` (und CSS im Stil des Editors), `site/lib` nur falls Markup in `editorSeite()` nötig
- Test: `site/vorlagen/beratung/src/js/editor*.test.js` (vorhandene Muster), Snapshot nur falls Editor-Seite betroffen

**Interfaces:**
- Consumes: Routen aus Task 1.
- Produces: im Editor ein Bereich mit Liste offener Entwürfe: Test, Client-Name, Begründung, Diff je Änderung (alt/neu), Badge „veraltet“, Buttons Vorschau, Übernehmen, Verwerfen. Alle Texte aus Entwürfen per `textContent`.

- [ ] **Step 1:** Test: Rendern einer Liste mit `begruendung: '<img src=x onerror=alert(1)>'` erzeugt nur Textknoten; veralteter Entwurf hat deaktivierten Übernehmen-Button; Übernehmen ruft `POST /api/editor/entwurf-uebernehmen` und lädt den Stand neu.
- [ ] **Step 2:** Test ausführen -> FAIL.
- [ ] **Step 3:** API-Funktionen `entwuerfeLaden()`, `entwurfUebernehmen(id)`, `entwurfVerwerfen(id)` in `editor-api.js`; Bereich in `editor.js`; „Vorschau“ nutzt die vorhandene Vorschau-Logik mit den Entwurfs-Änderungen ohne zu speichern. 409 -> Hinweis „Text wurde inzwischen geändert“.
- [ ] **Step 4:** Test -> PASS; Build laufen lassen, Editor lokal im Browser-MCP ansehen (Viewport 1280x800 und 390x844, je ein Screenshot).
- [ ] **Step 5:** Commit `Editor: Bereich Vorschläge der KI`.

### Task 3: OAuth
**Files:**
- Create: `server/oauth.js`, `server/oauth.test.js`
- Modify: `server/server.js` (Routen, Log ohne Query für `/oauth/`), `site/vorlagen/beratung/src/js/editor*.js` (Rückkehr nach Login)

**Interfaces:**
- Consumes: `sitzung.pruefe(req) -> {wer}|null`, `konfiguration(env) -> {origin, rpId}|null`.
- Produces `createOauth({ env, sitzung, dataDir, jetzt?, random? }) -> { routes, pruefeToken(req) -> {clientId, scope:'entwuerfe'}|null, clients() -> {id,name,erstellt}[], entferneClient(id) -> boolean }`.
- Routen: `GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-authorization-server`, `POST /oauth/register`, `GET|POST /oauth/authorize`, `POST /oauth/token`, `POST /oauth/widerrufen`. `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"` bei 401 von `/mcp` (Task 4).

- [ ] **Step 1:** Tests: Metadaten (issuer = origin, `code_challenge_methods_supported:['S256']`); Registrierung lehnt `http://evil.example` und Wildcards ab; kompletter Ablauf Code+PKCE -> Access+Refresh; falscher `code_verifier` -> `invalid_grant`; Code zweimal -> `invalid_grant` und Tokens widerrufen; abgelaufener Code (61 s); Refresh rotiert, alter Refresh wiederverwendet -> ganze Kette widerrufen; `authorize` ohne Sitzung -> 302 auf `/editor/#weiter=<authorize-URL>`; POST ohne CSRF-Token oder falscher Origin -> 403; Client-Name `<b>x</b>` erscheint escaped; Access-Token nach 1 h -> `pruefeToken` null; `entferneClient` widerruft alles.
- [ ] **Step 2:** `node --test server/oauth.test.js` -> FAIL.
- [ ] **Step 3:** `oauth.js` implementieren; Persistenz `oauth.json` (Clients, Refresh-Hashes, Zustimmungen), Access-Tokens und Codes nur im Speicher; Freigabeseite als einfaches serverseitig erzeugtes HTML mit strikter CSP, `X-Frame-Options: DENY`, `no-store`, CSRF-Token, Text „<Client> darf Entwürfe für Testtexte anlegen. Veröffentlichen darf er nicht.“ (Sie-Form). Editor-UI: nach erfolgreichem Passkey-Login zu `weiter` springen, nur wenn es mit `/oauth/authorize?` beginnt.
- [ ] **Step 4:** Tests -> PASS, `node --test server/*.test.js`.
- [ ] **Step 5:** Commit `OAuth: Registrierung, Freigabe per Passkey, Token`.

### Task 4: MCP-Endpunkt, Verdrahtung, CLI
**Files:**
- Create: `server/mcp.js`, `server/mcp.test.js`, `server/editor-zugriffe.js`
- Modify: `server/server.js`, `server/server.test.js`, `Dockerfile` falls CLI-Dateien aufgelistet werden

**Interfaces:**
- Consumes: `oauth.pruefeToken`, `entwuerfe.anlegen/liste`, `inhalte.liste/wirksam/verlauf`, `createLimiter`.
- Produces `createMcp({ env, inhalte, entwuerfe, oauth, log, jetzt? }) -> { routes }` mit `POST /mcp` (JSON-RPC 2.0: `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`); `GET /mcp` -> 405. Tools: `tests_auflisten`, `regeln_lesen`, `text_lesen {testId, pfad?}`, `entwurf_anlegen {testId, aenderungen:[{datei,pfad,neu}], begruendung?}`, `entwuerfe_auflisten`, `verlauf {testId}`.
- CLI: `node server/editor-zugriffe.js --liste | --entfernen <client-id>` (entfernt Client, Tokens, offene Entwürfe des Clients).

- [ ] **Step 1:** Tests: ohne Token 401 mit `WWW-Authenticate`; `tools/list` nennt genau die sechs Tools und kein Veröffentlichen; `entwurf_anlegen` legt Entwurf an und ändert `inhalte.wirksam` nicht; `<`-Text -> Tool-Fehler mit Meldung, kein Entwurf; kaputtes JSON -> JSON-RPC `-32700`, unbekannte Methode `-32601`, Batch-Array -> `-32600`, Body > 256 KB -> 413; 21. Aufruf pro Stunde -> Fehler `rate_limited`; Editor-Cookie auf `/mcp` -> 401 und MCP-Token auf `/api/editor/stand` -> 401; ohne Konfiguration -> 503; Logzeile enthält Client-ID, Tool, Code, aber keinen Text.
- [ ] **Step 2:** `node --test server/mcp.test.js server/server.test.js` -> FAIL.
- [ ] **Step 3:** `mcp.js` mit eigener JSON-RPC-Schicht (nur JSON-Antworten, Protokollversion `2025-06-18` zurückgeben, Tool-Fehler als `isError:true`-Ergebnis); in `server.js` `oauth`, `entwuerfe`, `mcp` erzeugen und Routen einhängen, `entwuerfe` an `createEditorApi` geben; CLI nach Muster `editor-einladung.js`. Optional `EDITOR_MELDUNG_URL`-Hinweis „KI-Vorschlag wartet“ (ohne Text).
- [ ] **Step 4:** `node --test server/*.test.js site/lib/*.test.js site/vorlagen/beratung/src/js/*.test.js` -> PASS. Lokal mit curl: Registrierung, Authorize, Token, `tools/list`.
- [ ] **Step 5:** Commit `MCP: Endpunkt, Tools und Zugriffs-CLI`.

### Task 5: Doku
**Files:**
- Modify: `CLAUDE.md`, `docs/anleitung-test-editor.md`

- [ ] **Step 1:** `CLAUDE.md` Abschnitt Test-Editor: Module, Routen, Env/Dateien (`oauth.json`, `entwuerfe.json`), CLI, Restrisiken, Pitfall „Overlay vor Test-Edits im Repo“ gilt weiter. Knapp halten (Stichworte wie in den Nachbarabsätzen).
- [ ] **Step 2:** Anleitung: Connector einrichten (URL, Freigabe mit Passkey), Entwürfe im Editor prüfen, Zugriff entfernen.
- [ ] **Step 3:** Commit `Doku: MCP-Connector`; danach Push des Branches und `ci_wait` mit dem gepushten Commit.
