# DECISIONS.md — Architekturentscheidungen & Ersetzungen (`SUPERSEDED`)

Dieses Protokoll dokumentiert größere Richtungsänderungen, damit keine veralteten Anforderungen versehentlich neu umgesetzt werden.

---

## DEC-001: Web/Vercel → Local-First Windows-Desktop (Electron 40)
- **Ersetzt:** Ursprüngliche Web/Vercel-Planung (Commit `8a6c065`)
- **Grund:** Eine Browser-Seite kann im Hintergrund bei geschlossenem Tab nicht dauerhaft mit maximaler lokaler Engine-Leistung rechnen. Auf diesem Windows-PC sind Node.js/Electron verfügbar, jedoch kein Rust/MSVC-Toolchain (deshalb Electron 40 + `node:sqlite` + nativer Stockfish 19 statt Tauri 2).
- **Status:** Aktiv seit `v2.0.0`.

## DEC-002: Aggressive CPU-Defaults → 1 Thread / 128 MB / ≤ 10 % Duty-Cycle
- **Ersetzt:** Frühere `balanced`-Voreinstellung (`4 Threads`, `1024 MB Hash`, `MultiPV 3`, ungedrosselt).
- **Grund:** Verbrauchte bis zu `100 %` CPU-Spitzen auf 8 Kernen und störte den normalen PC-Betrieb.
- **Neue Lösung:** Standardmäßig `1 Thread`, `128 MB Hash`, `PRIORITY_LOW` (`BELOW_NORMAL`) und exakte Duty-Cycle-Pause zwischen Stellungen (Ziel: `≤ 10 %` Gesamt-PC-CPU). Profil `Maximal` bleibt als explizites Opt-in verfügbar.
- **Status:** Aktiv seit `d9713bd` / `v2.1.0`.

## DEC-003: 500-Partien-Importlimit → Vollständiger Import in 9er-Blöcken (`IMP-002`)
- **Ersetzt:** `IMP-OLD-500` (`backfillLimit: 500`)
- **Grund:** Das Chess.com-Profil `withoutmax` besitzt live **`877` Partien** (`873` Standard + `4` Varianten); das 500-Limit schnitt `375` reale Partien ab und verfälschte langfristige Rating-Historien.
- **Neue Lösung:** Import aller verfügbaren Monatsarchive in **9er-Blöcken** (`IMPORT_BATCH_SIZE = 9`) mit Wiederaufnahme & inkrementellem Catch-up bei ≥ 9 neuen Partien.
- **Status:** Aktiv seit `v2.2.0` (`6e6101c`).

## DEC-004: 500-Partien- bzw. 50/450-Analyse → Fokus auf Top 10 Detailanalyse (`ANA-001`)
- **Ersetzt:** `ANA-OLD-500` (500 Partien automatisch analysieren) und `ANA-OLD-50-450` (rollierendes Löschen alter Zuglisten nach 50 + automatische Kompakt-Analyse von 450 Partien).
- **Grund:** Hunderte ältere Partien automatisch zu analysieren kostet zu viel Rechenzeit und bringt im Alltag wenig Mehrwert. Zudem sollten bestehende Detailanalysen älterer Partien nicht automatisch gelöscht werden.
- **Neue Lösung:** Automatische Stockfish-Detailanalyse (`MultiPV ≥ 2`, solide Tiefe) **nur für die 10 neuesten** geeigneten Partien (`DETAILED_WINDOW_LIMIT = 10`). Ältere Partien bleiben vollständig für Statistiken/Ratings/Suche erhalten, vorhandene Analysen werden nie gelöscht, und jede ältere Partie lässt sich manuell detailliert analysieren.
- **Status:** Aktiv seit `v2.2.0` (`6e6101c`).

## DEC-005: Zentrale Datenbank `sigma-analysis.db` + Schema-Versionierung + Vorab-Backup
- **Ersetzt:** Alter Dateiname `sigma-analyse.sqlite`.
- **Grund:** Klare Benennung, sichere Migrationen über `schema_meta` (`schema_version = 4`), automatisches `.legacy-backup` bzw. `.pre-v4.bak` vor jeder Schema-Änderung.
- **Status:** Aktiv seit `v2.1.0` / erweitert in `v2.2.0`.

## DEC-006: Pflicht-Release-Artefakt bei jedem GitHub-Update
- **Grund:** Quellcode-Commits ohne aktualisierte Windows-EXE ließen Nutzer auf veralteten Builds (`v2.0.0` mit 4 Threads!).
- **Regel:** Jedes offizielle Update erhöht `package.json`-Version, pflegt `CHANGELOG.md`, baut Installer + Portable EXE, smoke-testet sie und lädt beide auf GitHub Releases hoch.
- **Status:** Aktiv seit `v2.1.0`.

## DEC-007: Crash-sichere Import-Checkpoints & Zero-Dependency ZIP-Diagnose
- **Grund:** Einzelne Archiv-Fehler (z. B. HTTP `500`/`502`/`429`) oder Prozessabbrüche ließen den Import abbrechen, ohne den Fortschritt pro Archiv/Block nachvollziehbar zu persistieren. Gleichzeitig fehlte ein lokales, datenschutzfreundliches Feedback- & Diagnosetool.
- **Neue Lösung:** SQLite-Schema `v5` (`import_archives`, `import_errors`, `import_state`, `feedback_reports`), Block-Checkpoints nach jedem 9er-Block mit `mode: 'resume'`, `autoRestartBlocked`-Stoppflag bei „Alle Hintergrundaufgaben abbrechen“, globaler Crash-Logger (`logs/sigma-analyse.log`) sowie reiner Pure-TS-ZIP-Writer (`electron/zipBuilder.ts`) ohne zusätzliche npm-Abhängigkeiten.
- **Status:** Aktiv seit `v2.3.0`.

## DEC-008: Klick auf `X` beendet die Anwendung standardmäßig vollständig (`APP-001`)
- **Ersetzt:** Früheres Standardverhalten `minimizeToTray: true` (Fenster wurde beim Klick auf `X` lediglich versteckt).
- **Grund:** Nutzer erwarten, dass die Anwendung über das `X` zuverlässig vollständig beendet wird (keine laufenden Hintergrund- oder Stockfish-Prozesse), u. a. um Updates problemlos installieren zu können.
- **Neue Lösung:** Standardwert `minimizeToTray: false` inkl. einmaliger Migration `close_behavior_v240` für Bestandsinstallationen (explizites erneutes Aktivieren in den Einstellungen bleibt möglich). `performCleanShutdown()` stoppt Warteschlange/Timer/Import, beendet Stockfish (inkl. `taskkill /T /F` auf Windows), checkpointet & schließt SQLite, zerstört den Tray und beendet den Prozess vollständig.
- **Status:** Aktiv seit `v2.4.0`.

## DEC-009: Nur „Letzte 24 Stunden“ statt doppeltem „Heute“-Filter (`DASH-001`)
- **Ersetzt:** Separater Zeitraumfilter `'today'` neben `'24h'`.
- **Grund:** Vermeidet Überschneidung/Verwirrung; der gleitende Filter **„Letzte 24 Stunden“** (`now - 24h`) liefert konsistent die jüngste Aktivität unabhängig von Mitternacht.
- **Status:** Aktiv seit `v2.4.0`.

## DEC-010: Automatische Partieerkennung über bestehenden `/stats`-Endpunkt (`ELO-001`–`ELO-008`)
- **Grund:** Chess.com veröffentlicht Rating-Änderungen in `/pub/player/{username}/stats` oft schneller als neue Partien in den Monatsarchiven.
- **Neue Lösung:** Minimal-invasive Erweiterung (`electron/eloWatcher.ts`, Integration in `backgroundWorker.ts` & `main.ts`) ohne Änderung von UI/Statistiken/Training/Eröffnungen: `90s`-Poll, getrennte Überwachung von `rapid`/`blitz`/`bullet`, persistenter Pending-Status in `kv_settings` (`elo_sync_state`), Retry-Backoff (`30s–180s`), eindeutige Partienidentifikation über echte PGN-Daten, sofortige Prioritätsanalyse (`phase: 1, priority: 3500`) mit Duplikatschutz und unveränderten CPU-Grenzen.
- **Status:** Aktiv seit `v2.5.0`.

## DEC-011: JSON- + PGN-Archivabgleich & einheitlicher Sync-Dienst (`BUG-001`–`BUG-010`)
- **Grund:** Live reproduziert bei `withoutmax`: Chess.com's JSON-Archiv (`/games/2026/12`, 191 Partien) hing hinter dem offiziellen PGN-Archiv (`/games/2026/12/pgn`, 192 Partien inkl. `tymon301017`) zurück. Zudem liefen „Profil aktualisieren“ und „Neue Partien prüfen“ über getrennte Codepfade, und manuelle Prüfungen nutzten bedingtes `304`-Caching.
- **Neue Lösung:** Beide Buttons nutzen exakt denselben Sync-Dienst (`checkNewGamesFromChessCom(..., forceRefresh: true)`). Bei `update`/`latest`-Prüfungen des aktuellen Monats wird zusätzlich das offizielle `/pgn`-Archiv abgeglichen (selbst bei JSON `HTTP 304`), Elo-Änderungen sind nur ein zusätzlicher Hinweis (keine Bedingung!). `upsertGames()` verhindert Duplikate zwischen `cc:<numeric-url>`, `cc:<uuid-link>` und `pgn:<hash>` via ID/URL/Zug-Fingerprint.
- **Status:** Aktiv seit `v2.5.1`.
