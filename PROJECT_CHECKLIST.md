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
  - [x] `PROJECT_STATUS.md` angelegt
  - [x] `PROJECT_CHECKLIST.md` mit eindeutigen IDs angelegt
  - [x] `AGENT_HANDOFF.md` für nahtlose Wiederaufnahme angelegt
  - [x] `DECISIONS.md` mit allen `SUPERSEDED`-Entscheidungen angelegt
- [x] `DONE` **DOC-002**: `CHANGELOG.md` pflegen (v2.0.0, v2.1.0, v2.2.0 dokumentiert).

## Architektur & Datenspeicherung (`DB-*`)
- [x] `DONE` **DB-001**: Local-First Desktop-Architektur (Electron 40 + React 19 + Vite + `node:sqlite`).
- [x] `DONE` **DB-002**: Zentrale SQLite-Datei `%APPDATA%\SIGMA-ANALYSE\sigma-analysis.db` mit verlustfreier Legacy-Übernahme (`sigma-analyse.sqlite.legacy-backup`).
- [x] `DONE` **DB-003**: Datenbank-Schema `v4` mit automatischem Vorab-Backup (`.pre-v4.bak`), `pgn_hash`, `pinned_detailed`, `opponent_name`-Index & `notifications`-Tabelle.
- [x] `DONE` **DB-004**: Backup-/Wiederherstellungsfunktion (`.db` / `.sqlite`) & JSON-Export in den Einstellungen.
- [x] `DONE` **DB-005**: `compact_analyses`-Tabelle für archivierte Zusammenfassungen (bestehende Daten bleiben erhalten).

## Chess.com-Import (`IMP-*`)
- [x] `DONE` **IMP-001**: Offizielle Chess.com Published Data API (Profil, Stats, Archive, Monatsarchive, ETag/304/429-Handling).
- [x] `DONE` **IMP-002**: 500-Partien-Begrenzung entfernt — vollständiger Import aller verfügbaren Partien (live `877` für `withoutmax`).
- [x] `DONE` **IMP-003**: Schrittweises Speichern in **9er-Blöcken** (`IMPORT_BATCH_SIZE = 9`) mit Wiederaufnahme & Fortschrittsanzeige.
- [x] `DONE` **IMP-004**: Inkrementelle Aktualisierung beim Start (Top 10 prüfen; automatischer Vollabgleich bei ≥ 9 neuen Partien oder fehlendem Erst-Vollabgleich).
- [x] `DONE` **IMP-005**: Manueller PGN-Import inkl. `[%eval ...]`, `[%clk ...]` und Kommentaren.
- [x] `DONE` **IMP-006**: Chess960 / `oddschess`-Varianten bleiben erhalten (`isStandardVariant`-Kennzeichnung).
- [-] `SUPERSEDED` **IMP-OLD-500**: Rückwirkender Erstimport limitiert auf 500 Partien → ersetzt durch `IMP-002` (siehe `DECISIONS.md`).

## Stockfish-Engine & Ressourcen (`ENG-*`)
- [x] `DONE` **ENG-001**: Automatischer Download & UCI-Handshake der nativen Stockfish-19-Engine (`98,3 MB`, `x86-64 Universal`).
- [x] `DONE` **ENG-002**: Konservative Standardwerte (`1 Thread`, `128 MB Hash`, `PRIORITY_LOW` / `BELOW_NORMAL`, `10 %` CPU-Ziel via Duty-Cycle-Pause).
- [x] `DONE` **ENG-003**: 4 Ressourcenprofile (`quiet` 5 %, `balanced` 10 %, `fast` 25 %, `max` 100 % Opt-in) + eigener Slider.
- [x] `DONE` **ENG-004**: Echte per-PID-CPU-Messung (getrennt nach Gesamt-PC-% und 1-Kern-%) + Auto-Beendigung im Leerlauf (`liveEngine` nach 30 s).
- [x] `DONE` **ENG-005**: Bereich **„Engine-Informationen und Diagnose“** (gewünscht vs. angewendet vs. gemessen + JSON-Export + ehrlicher CPU-Hinweis).
- [x] `DONE` **ENG-006**: `UCI_Chess960`-Unterstützung für Chess960-Partien.

## Analyse & Warteschlange (`ANA-*`)
- [x] `DONE` **ANA-001**: Top-10-Detailanalyse-Logik (P1 allerneueste Partie, P2 restliche 9; MultiPV ≥ 2, solide Tiefe).
- [x] `DONE` **ANA-002**: Strenge Idempotenz (`gameId` + `pgnHash` + `profile` + `engineVersion`) verhindert doppelte Jobs & unnötige Neuberechnungen.
- [x] `DONE` **ANA-003**: Ältere Partien (> 10) werden nicht automatisch analysiert; manuelle Detailanalyse bleibt möglich (`pinned_detailed`).
- [x] `DONE` **ANA-004**: Bestehende Analysen auf älteren Partien werden **niemals gelöscht**, wenn sie aus den Top 10 fallen.
- [x] `DONE` **ANA-005**: 8-stufige Zugklassifizierung (inkl. ausgeschriebenem **Brilliant** und **Okay**) & korrekte Weiß/Schwarz-Perspektive.
- [x] `DONE` **ANA-006**: Optimierte Brilliant-Erkennung (Weiß & Schwarz, Negativkontrollen getestet, Highlight-Karte in Partieansicht, ehrlicher Hinweis bei Kompakt-Analysen).
- [x] `DONE` **ANA-007**: System-Tray-Hintergrundbetrieb (Minimieren, Pause, Fortsetzen, Status, Beenden) & Persistenz über Neustarts.
- [-] `SUPERSEDED` **ANA-OLD-500**: Automatische Hintergrundanalyse aller 500 Partien → ersetzt durch `ANA-001` (siehe `DECISIONS.md`).
- [-] `SUPERSEDED` **ANA-OLD-50-450**: Rollierendes Löschen alter Zuglisten nach 50 Partien + automatische Kompakt-Neuanalyse von 450 Partien → ersetzt durch `ANA-001` / `ANA-004` (siehe `DECISIONS.md`).

## Statistiken & Ratings (`STAT-*`)
- [x] `DONE` **STAT-001**: Vollständige Rating-Historie für Rapid, Blitz, Bullet aus allen importierten Partien.
- [x] `DONE` **STAT-002**: 8 Zeitraumfilter (`Heute`, `Letzte 24 Stunden`, `Letzte 48 Stunden`, `Letzte 7 Tage`, `Letzter Monat`, `Letzte 6 Monate`, `Letztes Jahr`, `Alle Partien`).
- [x] `DONE` **STAT-003**: Saubere Trennung von „Heute“ (lokale Mitternacht) und „Letzte 24 Stunden“ (rollierend).
- [x] `DONE` **STAT-004**: Elo-Zuwachs (`Ende - Start`), Start-/End-/Best-Rating, Gewinnquote, Weiß vs. Schwarz pro Zeitraum.
- [x] `DONE` **STAT-005**: Ehrliche Genauigkeit ausschließlich aus analysierten Partien inkl. Abdeckungsanzeige (`Basis: X von Y Partien`).
- [x] `DONE` **STAT-006**: Eigene Seite `/statistics` + verbesserte Rating-Karte im Dashboard (Design erhalten).

## Benutzeroberfläche & Navigation (`UI-*`)
- [x] `DONE` **UI-001**: Dark / Light / System Mode für alle Bereiche.
- [x] `DONE` **UI-002**: Einklappbare linke Sidebar (+ Mobile Drawer) mit Dashboard, Meine Partien, Analysen, Eröffnungen, Training, Statistiken, Einstellungen.
- [x] `DONE` **UI-003**: Zentrale Live-Suche in der Sidebar (SQLite `searchGames`: Gegnername, Datum, Ergebnis, Eröffnung, Zeitkontrolle).
- [x] `DONE` **UI-004**: Benutzerprofil am unteren Ende der Sidebar mit Klick-Menü (Username, Ratings, Aktualisieren, Einstellungen, Profil entfernen).
- [x] `DONE` **UI-005**: Bereich **„Über Sigma-Analyse“** mit realen Build-Metadaten (`appVersion`, `buildDate`, `gitCommit`, `dbSchemaVersion`, `stockfishVersion`).
- [x] `DONE` **UI-006**: Bestehendes Dashboard-Layout und Design weitgehend unverändert erhalten.

## Benachrichtigungen & Teilen (`NOTIF-*`, `SHARE-*`)
- [x] `DONE` **NOTIF-001**: Benachrichtigungsglocke in oberer Leiste mit Ungelesen-Zähler, Gelesen / Alle gelesen / Entfernen.
- [x] `DONE` **NOTIF-002**: Deduplizierte **Brilliant**-Benachrichtigungen nur aus echten Detailanalysen; Klick springt auf `/games/:id?ply=N`.
- [x] `DONE` **NOTIF-003**: Optionale native Windows-Benachrichtigungen (umschaltbar in Einstellungen).
- [x] `DONE` **SHARE-001**: Dialog **„Analyse teilen“** mit auswählbaren Inhalten & Datenschutz-Hinweis (nur diese eine Partie).
- [x] `DONE` **SHARE-002**: Eigenständiger offlinefähiger interaktiver HTML-Export (SVG-Brett, Navigation, Zugliste, Graph, Brilliant).
- [x] `DONE` **SHARE-003**: Annotierter PGN-Export (`[%eval]`, `[%clk]`, Kommentare) & PDF-Bericht-Export (`printToPDF`).

## Eröffnungen & Training (`OPN-*`, `TRN-*`)
- [x] `DONE` **OPN-001**: Persistenter SQLite-Cache `opening_stats_cache` (`0,03 ms` warm) & schnelle Details (`23,22 ms` für 140 Partien).
- [x] `DONE` **OPN-002**: Deutsches Eröffnungslexikon mit interaktivem Schritt-für-Schritt-Beispielbrett (getrennt von eigenen Partien).
- [x] `DONE` **TRN-001**: Paginiertes SQL-Training (`6,71 ms` statt `21.398 ms` Freeze) mit Erhalt aller `2.340+` Positionen & Diagnose.

## Tests & Veröffentlichung (`TEST-*`, `REL-*`)
- [x] `DONE` **TEST-001**: TypeScript (`npm.cmd run typecheck`) — 0 Fehler.
- [x] `DONE` **TEST-002**: ESLint (`npm.cmd run lint`) — 0 Fehler, 0 Warnungen.
- [x] `DONE` **TEST-003**: Unit- & Integrationstests (`npm.cmd test`) — `6/6` Dateien, `27/27` Tests bestanden.
- [x] `DONE` **REL-001**: GitHub-Release **`v2.1.0`** inkl. `SIGMA-ANALYSE.Setup.2.1.0.exe` & `SIGMA-ANALYSE-Portable-2.1.0.exe` veröffentlicht.
- [x] `DONE` **REL-002**: Quellcode **`v2.2.0`** committet & auf `origin/main` gepusht (`6e6101c`).
- [x] `DONE` **REL-003**: Windows-EXEs **`v2.2.0`** bauen, smoke-testen, Git-Tag `v2.2.0` setzen & als GitHub-Release veröffentlichen.
  - [x] `npm.cmd run build` erfolgreich (`v2.2.0`)
  - [x] `npm.cmd run dist:win` erfolgreich (`Setup 2.2.0.exe` `110.921.776` B, `Portable-2.2.0.exe` `100.435.352` B)
  - [x] Isolierter EXE-Smoke-Test mit Kopie der realen DB (`schema_version = 4`, `.legacy-backup`, `504/504` Gegner-Index, `2.462` Karten, `31` Detailanalysen, `1 Thread / 128 MB / 10 % CPU`)
  - [x] PE-Versionen (`2.2.0`) geprüft (`Setup 2.2.0`, `Portable 2.2.0`, `Unpacked 2.2.0.0`)
  - [x] Git-Tag `v2.2.0` gepusht (`6e6101c`)
  - [x] GitHub-Release `v2.2.0` mit beiden `.exe`-Assets veröffentlicht & via `gh release view v2.2.0` verifiziert
