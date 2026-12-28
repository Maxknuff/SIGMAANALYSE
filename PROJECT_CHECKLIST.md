# PROJECT_CHECKLIST.md — SIGMA-ANALYSE

> Status-Legende:
> - `[ ] TODO` — Noch nicht begonnen
> - `[~] IN_PROGRESS` — Wird gerade bearbeitet / noch nicht vollständig verifiziert
> - `[x] DONE` — Vollständig implementiert **und** verifiziert
> - `[!] BLOCKED` — Aktuell blockiert
> - `SUPERSEDED` — Durch eine neuere Nutzeranforderung ersetzt (Details in `DECISIONS.md`)

---

## Dauerhafte Prozess- & Dokumentationsaufgaben (`DOC-*`)
- [x] `DONE` **DOC-001**: Dauerhaftes Projektgedächtnis einrichten (`PROJECT_STATUS.md`, `PROJECT_CHECKLIST.md`, `AGENT_HANDOFF.md`, `DECISIONS.md`).
- [x] `DONE` **DOC-002**: `CHANGELOG.md` pflegen (`v2.0.0` bis `v2.4.0`).
- [x] `DONE` **DOC-003**: Professionelles GitHub-`README.md` mit Badges, Inhaltsverzeichnis, Feature-Tabelle, Installation, Systemvoraussetzungen, Datenschutz, Fehlerbehebung & Lizenzen.
- [x] `DONE` **DOC-004**: Screenshot-Verzeichnis (`docs/screenshots/README.md`) angelegt (ohne erfundene Bilder).

## Vollständiges Schließen (`APP-*` — v2.4.0)
- [x] `DONE` **APP-001**: Schließen über `X` vollständig implementieren (`minimizeToTray: false` Standard + einmalige Migration `close_behavior_v240`, `performCleanShutdown`, `isShuttingDown`-Guard gegen Teardown-Race, `process.exit(0)`-Sicherheitsnetz; Tray-Option „Programm vollständig beenden“). Smoke-getestet: `ExitCode=0`, `0` Restprozesse.
- [x] `DONE` **APP-002**: Hintergrundprozesse, Timer, Import & SQLite (`wal_checkpoint(TRUNCATE)`) beim Beenden sauber stoppen und speichern. Smoke-getestet: `WAL = 0`, `0` Log-Fehler, `877/41/4167` erhalten.
- [x] `DONE` **APP-003**: Keine verbleibenden Stockfish-Prozesse (`quit` + Stdio-Destroy + `taskkill /PID ... /T /F` auf Windows). Smoke-getestet: `0` verbleibende Stockfish-Prozesse.

## Architektur & Datenspeicherung (`DB-*`)
- [x] `DONE` **DB-001**: Local-First Desktop-Architektur (Electron 40 + React 19 + Vite + `node:sqlite`).
- [x] `DONE` **DB-002**: Zentrale SQLite-Datei `%APPDATA%\SIGMA-ANALYSE\sigma-analysis.db` mit verlustfreier Legacy-Übernahme.
- [x] `DONE` **DB-003**: Datenbank-Schema `v4` (`opponent_name`-Index, `notifications`, `pgn_hash`, `pinned_detailed`).
- [x] `DONE` **DB-004**: Backup-/Wiederherstellungsfunktion (`.db` / `.sqlite`) & JSON-Export in den Einstellungen.
- [x] `DONE` **DB-005**: `compact_analyses`-Tabelle für archivierte Zusammenfassungen.
- [x] `DONE` **DB-006**: Datenbank-Schema **`v5`** mit automatischem Vorab-Backup (`.pre-v5.bak`), `import_archives`, `import_errors`, `import_state` & `feedback_reports` + Recovery unterbrochener `running`-Importe als `paused`.

## Chess.com-Import & Absturzsicherheit (`IMP-*`)
- [x] `DONE` **IMP-001**: Offizielle Chess.com Published Data API (Profil, Stats, Archive, Monatsarchive, ETag/304/429-Handling).
- [x] `DONE` **IMP-002**: 500-Partien-Begrenzung vollständig entfernt — alle verfügbaren Partien (live `877/877` für `withoutmax`).
- [x] `DONE` **IMP-003**: Schrittweises Speichern in **9er-Blöcken** (`IMPORT_BATCH_SIZE = 9`) mit SQLite-Transaktion & Event-Loop-Yield (`setImmediate`).
- [x] `DONE` **IMP-004**: Inkrementelle Aktualisierung beim Start (Top 10 prüfen; automatischer Vollabgleich bei ≥ 9 neuen Partien oder fehlendem Erst-Vollabgleich).
- [x] `DONE` **IMP-005**: Manueller PGN-Import inkl. `[%eval ...]`, `[%clk ...]` und Kommentaren.
- [x] `DONE` **IMP-006**: Chess960 / `oddschess`-Varianten bleiben erhalten.
- [x] `DONE` **IMP-007**: Absturzursache & Hängenbleiben bei ~502–530 Partien behoben: kein Gesamtabbruch bei einzelnen HTTP `429`/`500`/`502`-Archiven, Retry mit Backoff, Einzelfehler-Isolation in `import_errors` inkl. Retry-Button, persistente Block-Checkpoints & `mode: 'resume'`.
- [x] `DONE` **IMP-008**: Ehrlicher Abschlussstatus je Archiv (Vollständig synchronisiert vs. Unvollständig mit fehlgeschlagenen Archiven).
- [x] `DONE` **IMP-009**: Kontrolliertes Limit-Eingabefeld in den Einstellungen (Standard: „Alle verfügbaren Partien“, optional `1000`/`2000`/etc. ohne Überschreiben beim Tippen).
- [-] `SUPERSEDED` **IMP-OLD-500**: Rückwirkender Erstimport limitiert auf 500 Partien → ersetzt durch `IMP-002` (siehe `DECISIONS.md`).

## Stockfish-Engine & Ressourcen (`ENG-*`)
- [x] `DONE` **ENG-001**: Automatischer Download & UCI-Handshake der nativen Stockfish-19-Engine (`98,3 MB`).
- [x] `DONE` **ENG-002**: Konservative Standardwerte (`1 Thread`, `128 MB Hash`, `PRIORITY_LOW`, `10 %` CPU-Ziel via Duty-Cycle-Pause).
- [x] `DONE` **ENG-003**: 4 Ressourcenprofile (`quiet`/`balanced`/`fast`/`max`) + eigener Slider.
- [x] `DONE` **ENG-004**: Echte per-PID-CPU-Messung + Auto-Beendigung im Leerlauf.
- [x] `DONE` **ENG-005**: Bereich „Engine-Informationen und Diagnose“ (gewünscht vs. angewendet vs. gemessen + JSON-Export).
- [x] `DONE` **ENG-006**: `UCI_Chess960`-Unterstützung.

## Analyse & Warteschlange (`ANA-*`, `QUE-*`)
- [x] `DONE` **ANA-001**: Top-10-Detailanalyse-Logik (P1 neueste Partie, P2 restliche 9; MultiPV ≥ 2).
- [x] `DONE` **ANA-002**: Strenge Idempotenz (`gameId` + `pgnHash` + `profile` + `engineVersion`).
- [x] `DONE` **ANA-003**: Ältere Partien (> 10) nicht automatisch analysiert; manuelle Detailanalyse möglich.
- [x] `DONE` **ANA-004**: Bestehende Analysen werden niemals gelöscht.
- [x] `DONE` **ANA-005**: 8-stufige Zugklassifizierung (inkl. ausgeschriebenem **Brilliant** und **Okay**).
- [x] `DONE` **ANA-006**: Optimierte Brilliant-Erkennung + Highlight-Karte.
- [x] `DONE` **ANA-007**: System-Tray-Hintergrundbetrieb & Persistenz über Neustarts.
- [x] `DONE` **QUE-001**: Klare Steuerung: Pausieren, Fortsetzen, Aktuelle abbrechen, **Alle Analysen abbrechen**, **Alle Hintergrundaufgaben abbrechen** (stoppt Import/Sync/Stockfish, setzt `autoRestartBlocked = true`, bewahrt alle gespeicherten Daten).
- [-] `SUPERSEDED` **ANA-OLD-500**: Automatische Hintergrundanalyse aller 500 Partien → ersetzt durch `ANA-001`.
- [-] `SUPERSEDED` **ANA-OLD-50-450**: Rollierendes Löschen nach 50 + automatische Kompakt-Analyse → ersetzt durch `ANA-001` / `ANA-004`.

## Statistiken & Ratings (`STAT-*`, `DASH-*`)
- [x] `DONE` **STAT-001**: Vollständige Rating-Historie für Rapid, Blitz, Bullet aus **allen** importierten Partien.
- [x] `DONE` **DASH-001**: Doppelten Zeitraumfilter **„Heute“** vollständig entfernt.
- [x] `DONE` **DASH-002**: Gleitender Filter **„Letzte 24 Stunden“** (`now - 24h`) als einziger kurzfristiger Zeitraumfilter (`24h`, `48h`, `7d`, `1m`, `6m`, `1y`, `all`).
- [x] `DONE` **DASH-003**: Uhrzeiten (`DD.MM. HH:mm`) in Rating-Diagrammen und ausführlichen Tooltips (Datum, Uhrzeit, Rating vor/nach Partie, Delta, Gegner, Ergebnis).
- [x] `DONE` **DASH-004**: Echte zeitliche Abstände über `timestampMs` (`scale="time"`); mehrere Partien am selben Tag werden einzeln dargestellt.
- [x] `DONE` **STAT-002**: ACPL-Berechnung geprüft — nutzt ausschließlich eigene analysierte Züge mit korrekter Perspektive (`evalMath.ts` + gewichtete Aggregation).
- [x] `DONE` **STAT-003**: CP-Anzeigen & Einheiten korrigiert (`CP` statt `%`, Bauernwert-Einordnung & Tooltips in Dashboard, Statistiken & Einzelpartie, klar getrennt von Genauigkeit `%`).
- [x] `DONE` **STAT-004**: Elo-Zuwachs, Start-/End-/Best-Rating, Gewinnquote, Weiß vs. Schwarz pro Zeitraum.
- [x] `DONE` **STAT-005**: Ehrliche Genauigkeit ausschließlich aus analysierten Partien inkl. Abdeckung.
- [x] `DONE` **STAT-006**: Eigene Seite `/statistics` + verbesserte Rating-Karte im Dashboard.
- [-] `SUPERSEDED` **STAT-OLD-TODAY**: Separater Filter „Heute“ neben „Letzte 24 Stunden“ → entfernt in `v2.4.0` (`DASH-001`).

## Benutzeroberfläche, Benachrichtigungen, Teilen & Feedback (`UI-*`, `NOTIF-*`, `SHARE-*`, `FB-*`)
- [x] `DONE` **UI-001**: Dark / Light / System Mode.
- [x] `DONE` **UI-002**: Einklappbare linke Sidebar (+ Mobile Drawer) inkl. Feedback-Link.
- [x] `DONE` **UI-003**: Live-SQLite-Gegnersuche in der Sidebar.
- [x] `DONE` **UI-004**: Benutzerprofil-Menü unten in der Sidebar.
- [x] `DONE` **UI-005**: „Über Sigma-Analyse“ mit realen Build-Metadaten (`appVersion`, `buildDate`, `gitCommit`, `dbSchemaVersion`).
- [x] `DONE` **UI-006**: Bestehendes Dashboard-Layout erhalten.
- [x] `DONE` **NOTIF-001**: Benachrichtigungsglocke mit Ungelesen-Zähler.
- [x] `DONE` **NOTIF-002**: Deduplizierte Brilliant-Alerts (`/games/:id?ply=N`).
- [x] `DONE` **NOTIF-003**: Optionale native Windows-Benachrichtigungen.
- [x] `DONE` **SHARE-001**: Dialog „Analyse teilen“ (Datenschutz: nur gewählte Partie).
- [x] `DONE` **SHARE-002**: Eigenständiger interaktiver HTML-Export.
- [x] `DONE` **SHARE-003**: Annotierter PGN- & PDF-Export.
- [x] `DONE` **FB-001**: Bereich **Feedback & Diagnose** (`/feedback`) mit 9 Kategorien, automatischer Diagnosesammlung, Logs (`electron/logger.ts`), Username-Schwärzung (`PLAYER_REDACTED`), Vorschau & Bestätigung.
- [x] `DONE` **FB-002**: Export als **ZIP** (reiner TS-Writer `electron/zipBuilder.ts`), **JSON**, **Markdown** und Zwischenablage.
- [x] `DONE` **FB-003**: Lokaler Feedbackverlauf (`feedback_reports`) & Import strukturierter JSON-Ergebnisberichte.

## Eröffnungen & Training (`OPN-*`, `OPEN-*`, `TRN-*`)
- [x] `DONE` **OPN-001**: Persistenter SQLite-Cache & schnelle Details (`23,22 ms`).
- [x] `DONE` **OPEN-001**: Eröffnungsbereich kompakter gestaltet (Standard: Top 8 gespielte Eröffnungen, optional auf alle aufklappbar, Theorie-Regal eingeklappt).
- [x] `DONE` **OPEN-002**: Auf tatsächlich gespielte Eröffnungen ausgerichtet (Tabs: `Häufigste`, `Weiß`, `Schwarz`, `Kürzlich`, `Favoriten` mit dauerhaft gespeicherten ★-Favoriten).
- [x] `DONE` **OPEN-003**: Deutsche Erklärungen, Beispielvarianten und interaktives Schritt-für-Schritt-Brett vollständig erhalten.
- [x] `DONE` **TRN-001**: Paginiertes SQL-Training (`6,71 ms`, Erhalt aller `2.340+` Positionen).

## Automatische Partieerkennung über Elo-Veränderungen (`ELO-*` — v2.5.0)
- [x] `DONE` **ELO-001**: Bestehende Rating-Überwachung untersuchen (`fetchStats`, `syncProfile`, `startAutoWatchTimer`, `checkNewGamesFromChessCom`, `enqueueGames`).
- [x] `DONE` **ELO-002**: Änderungen pro Zeitkontrolle getrennt erkennen (`rapid`, `blitz`, `bullet` — Rating, W/L/D-Zähler, `lastDate`).
- [x] `DONE` **ELO-003**: Neue Chess.com-Partien nach erkannten Rating-Veränderungen automatisch abrufen (inkl. Retry mit Backoff bei verzögerter Archiv-Veröffentlichung).
- [x] `DONE` **ELO-004**: Neue Partien eindeutig über Game-ID, Zeitpunkt, Archiv, PGN & Rating identifizieren (keine künstlichen Partien ohne PGN).
- [x] `DONE` **ELO-005**: Automatische Stockfish-Analyse mit höchster Priorität (`phase: 1, priority: 3500`, neueste zuerst) unter Beibehaltung aller CPU-Grenzen auslösen.
- [x] `DONE` **ELO-006**: Doppelte Analysejobs über Game-ID + `pgnHash` + `isAnalysisCurrent` + Queue-Status verhindern.
- [x] `DONE` **ELO-007**: Synchronisierungsstatus dauerhaft in SQLite (`elo_sync_state`) speichern & nach Neustart fortsetzen.
- [x] `DONE` **ELO-008**: Fehler- und Wiederholungslogik getestet (`tests/v250EloWatcher.test.ts` — alle 9 Pflichtszenarien bestanden).

## Dringender Bugfix: Chess.com-Partienerkennung (`BUG-*` — v2.5.1)
- [x] `DONE` **BUG-001**: Fehler bei der Partienerkennung live reproduziert (`withoutmax` vs `tymon301017` fehlt in JSON `/games/2026/12` [191], ist aber in PGN `/games/2026/12/pgn` [192] enthalten!).
- [x] `DONE` **BUG-002**: Letzte Änderungen an der Elo-Überwachung untersucht (`chesscom:refreshProfile` lud keine Partien ohne Elo-Änderung; getrennte Codepfade für beide Buttons; `database is not open` im `startLoop`-Catch beim Shutdown).
- [x] `DONE` **BUG-003**: Chess.com-API-Aufrufe überprüft (JSON- vs. PGN-Archiv-Verzögerung, ETag/`304`, `Cache-Control`).
- [x] `DONE` **BUG-004**: Game-ID-Erkennung & Endpoint-übergreifende Duplikaterkennung (`cc:<numeric>` ↔ `cc:<uuid>` ↔ `pgn:<hash>`) über ID/URL + Zug-Fingerprint abgesichert.
- [x] `DONE` **BUG-005**: „Profil aktualisieren“ über gemeinsamen Sync-Dienst (`checkNewGamesFromChessCom(..., forceRefresh: true)`) repariert (Profil + Ratings + neue Partien).
- [x] `DONE` **BUG-006**: „Neue Partien prüfen“ über denselben Sync-Dienst repariert (ohne bedingtes `304`-Caching + PGN-Fallback + klare Diagnose).
- [x] `DONE` **BUG-007**: Automatische Partienerkennung unabhängig von Elo-Änderung repariert (Elo bleibt nur zusätzlicher Hinweis).
- [x] `DONE` **BUG-008**: Doppelte Importe über kanonische Signatur verhindert (`findMatchingDuplicateGameId` in `electron/database.ts`).
- [x] `DONE` **BUG-009**: Alle 12 Pflichtszenarien (`tests/v251SyncBugfix.test.ts`, **`40/40`**) + **Live-Proof** (`withoutMax vs tymon301017` aus echtem Chess.com `/pgn` erkannt & importiert, 2. Lauf `0 neu / 193 vorh.`) bestanden.
- [x] `DONE` **BUG-010**: Neue Windows-Version (`v2.5.1`) bauen, smoke-testen und auf GitHub Releases veröffentlichen.
  - [x] Commit & Push auf `origin/main` (`5a04971`)
  - [x] `npm.cmd run dist:win` (`Setup 2.5.1.exe` `110.940.383` B, `Portable-2.5.1.exe` `100.445.525` B)
  - [x] E2E-EXE-Live-Test (`tymon301017` bei JSON `304` über `/pgn` erkannt, importiert & `phase: 1, priority: 3500`, `0` Duplikate, `ExitCode=0`, `0` Restprozesse, `WAL = 0`, `0` Log-Fehler)
  - [x] Git-Tag `v2.5.1` gepusht (`5a04971`)
  - [x] GitHub-Release `v2.5.1` inkl. beider EXEs veröffentlicht & via `gh release view v2.5.1` verifiziert

- [x] `DONE` **BUG-011**: **`v2.5.2`** — `activeSyncPromise` gegen stille Drops, Elo-Poll (`60s`) auch bei pausierter Analyse, `/pgn`-Abgleich auch bei gleicher Anzahl, Cloudflare-`Age`-Anzeige & `{ profile, sync }`-Toast.
  - [x] Commit & Push (`411c58f`), `typecheck`/`lint`/`test` (`41/41`)
  - [x] `npm.cmd run dist:win` (`Setup 2.5.2.exe` `110.940.685` B, `Portable-2.5.2.exe` `100.438.674` B)
  - [x] Smoke-Test (`Artemis_00228` bei JSON `304` über `/pgn` erkannt, importiert & `phase: 1, priority: 3500`, `ExitCode=0`, `0` Restprozesse, `WAL = 0`, `0` Log-Fehler)
  - [x] Git-Tag `v2.5.2` & GitHub-Release inkl. beider EXEs verifiziert
- [x] `DONE` **TEST-001**: TypeScript (`npm.cmd run typecheck`) — 0 Fehler (`v2.4.0`).
- [x] `DONE` **TEST-002**: ESLint (`npm.cmd run lint`) — 0 Fehler (`v2.4.0`).
## Tests & Veröffentlichung (`TEST-*`, `REL-*`)
- [x] `DONE` **TEST-003**: Unit-, Fehler-, Crash-Recovery-, ZIP-, v2.4.0-, v2.5.0-, v2.5.1- & v2.5.2-Sync-Tests (`npm.cmd test`) — `10/10` Dateien, **`41/41` Tests bestanden**.
- [x] `DONE` **TEST-004**: Live-API-Benchmark (`withoutmax`, alle 12 Archive) — **`877/877`**, `0` Fehler, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB, 2. Lauf `0` Duplikate.
- [x] `DONE` **REL-001**: GitHub-Release **`v2.1.0`** veröffentlicht.
- [x] `DONE` **REL-002**: Quellcode **`v2.2.0`** gepusht (`6e6101c`).
- [x] `DONE` **REL-003**: GitHub-Release **`v2.2.0`** veröffentlicht.
- [x] `DONE` **REL-004**: GitHub-Release **`v2.3.0`** veröffentlicht (`0c0e5bd`).
- [x] `DONE` **REL-005**: GitHub-Release **`v2.4.0`** veröffentlicht (`9d166d8`).
- [x] `DONE` **REL-006**: **`v2.5.0`** committen, Windows-EXEs bauen, smoke-testen, Git-Tag `v2.5.0` setzen & als GitHub-Release veröffentlichen.
  - [x] Commit & Push auf `origin/main` (`c0448c5`)
  - [x] `npm.cmd run dist:win` (`Setup 2.5.0.exe` `110.938.384` B, `Portable-2.5.0.exe` `100.444.297` B)
  - [x] Isolierter Smoke-Test (`elo_sync_state` live befüllt, `ExitCode=0`, `0` Restprozesse, `WAL = 0`, `0` Log-Fehler, `878/42/4167` erhalten)
  - [x] Git-Tag `v2.5.0` gepusht (`c0448c5`)
  - [x] GitHub-Release `v2.5.0` inkl. beider EXEs veröffentlicht & via `gh release view v2.5.0` verifiziert
