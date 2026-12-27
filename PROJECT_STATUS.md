# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.5.1`** (Bugfix-Release `v2.5.1` in Vorbereitung; vorheriges Release: **`v2.5.0`**, Tag `c0448c5`)
- **Aktueller Entwicklungsstand:** **`v2.5.1` kritischer Chess.com-Partienerkennungs-Bugfix live reproduziert (`191` JSON vs `192` PGN inkl. `tymon301017`), behoben, getestet (`40/40`) und live verifiziert (`1 neu`, 2. Lauf `0 neu` / `0` Duplikate).**
- **Letzte Aktualisierung:** `2026-12-27T21:24+01:00`
- **Aktuell bearbeiteter Bereich:** `BUG-010` — `v2.5.1` committen, Windows-EXEs bauen, smoke-testen und als GitHub-Release veröffentlichen.

---

## Gesamtfortschritt

| Bereich | Status | Zusammenfassung |
| --- | --- | --- |
| **Desktop-Grundlage (Electron 40 + React 19 + Vite)** | `[x] DONE` | Lokal auf Windows, System-Tray, Single-Instance, Dark/Light/System Mode, Global Crash-Logger |
| **Zentrale SQLite-Datenbank (`sigma-analysis.db`)** | `[x] DONE` | Schema `v5`, WAL, automatisches Backup (`.pre-v5.bak`), `import_archives`, `import_errors`, `import_state`, `feedback_reports` |
| **Absturzsicherer Chess.com-Vollimport (9er-Blöcke)** | `[x] DONE` | Keine versteckte 500/2000-Grenze, Checkpoints nach jedem 9er-Block, Retry bei `429`/`500`/`502`, Einzelfehler-Isolation, Live-Test: **`877/877`** (`12/12` Archive, `34,7 s`, `35 MB` Heap) |
| **Warteschlange & Alle Hintergrundaufgaben abbrechen** | `[x] DONE` | Pausieren vs. Fortsetzen vs. Aktuelle abbrechen vs. Alle Analysen abbrechen vs. **Alle Hintergrundaufgaben abbrechen** (`autoRestartBlocked`) |
| **Kontrolliertes Limit-Eingabefeld** | `[x] DONE` | Standard „Alle verfügbaren Partien“, optionales begrenztes Limit (`1000`/`2000`/etc.) ohne Zurückspringen auf `0` |
| **Stockfish-19-Integration & CPU-Drosselung** | `[x] DONE` | Nativer Auto-Installer (`98,3 MB`), UCI-Diagnose, `1 Thread`, `128 MB`, `PRIORITY_LOW`, Duty-Cycle-Limit `10 %` |
| **Top-10-Analyselogik & Brilliant-Erkennung** | `[x] DONE` | P1 neueste Partie, P2 restliche 9 (`MultiPV ≥ 2`), ältere Analysen bleiben erhalten |
| **Statistiken & Rating-Zeiträume** | `[x] DONE` | Rapid/Blitz/Bullet getrennt, 7 gleitende Filter (`24h`/`48h`/`7T`/`1M`/`6M`/`1J`/`Alle` — doppeltes `Heute` entfernt), echte Zeitachse mit Uhrzeiten & Deltas |
| **CP-/ACPL-Anzeige & Erklärungen** | `[x] DONE` | Gewichteter ACPL konsequent in `CP` (mit Bauernwert-Einordnung & Tooltips), klar getrennt von Genauigkeit (`%`) |
| **Kompakte Eröffnungen** | `[x] DONE` | Top 8 tatsächlich gespielte Eröffnungen, Tabs (`Häufigste`, `Weiß`, `Schwarz`, `Kürzlich`, `Favoriten` mit ★), Theorie-Regal einklappbar |
| **Vollständiges Schließen über `X`** | `[x] DONE` | `minimizeToTray: false` Std. + Migration `close_behavior_v240`, `performCleanShutdown`, `isShuttingDown`-Guard, `taskkill /T /F`, `WAL = 0`, `0` Restprozesse |
| **Professionelles GitHub-README** | `[x] DONE` | Komplett überarbeitet inkl. Badges, Feature-Tabelle, Datenschutz, Fehlerbehebung, Lizenzen & `docs/screenshots/README.md` |
| **Automatische Elo-Partieerkennung** | `[x] DONE` | Nutzt `fetchStats` (`/stats`), trennt Rapid/Blitz/Bullet, `90s`-Poll, persistentes `elo_sync_state`; **in `v2.5.1` ergänzt:** JSON+PGN-Archivabgleich & Elo-unabhängige Erkennung |
| **Bugfix Chess.com-Partienerkennung (`v2.5.1`)** | `[~] IN_PROGRESS` | Tests (`40/40`), Lint, Typecheck & Live-Proof (`tymon301017` erkannt & importiert, `0` Duplikate) bestanden; `dist:win`, Smoke-Test & Release folgen |

---

## Aktuelle Aufgabe
- **`BUG-010` (`[~] IN_PROGRESS`)**: `v2.5.1` committen, Windows-Installer & Portable EXE bauen, smoke-testen und als GitHub-Release `v2.5.1` veröffentlichen.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE (`v2.0.0`):** Vor dem Start von **`v2.3.0`** bitte die alte Instanz über den System-Tray beenden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei `786 kB` (gzip `235 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`7/7` Testdateien, `30/30` Tests grün).

---

## Letzter sicherer Fortschritt
- **Release-Commit / Tag:** `v2.5.0` → **`c0448c5`**
- **GitHub-Release:** https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.5.0
  - Installer (`110.938.384` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.0/SIGMA-ANALYSE.Setup.2.5.0.exe
  - Portable (`100.444.297` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.0/SIGMA-ANALYSE-Portable-2.5.0.exe
- **Verifizierter Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf Kopie der echten DB):**
  - PE-Versionen: Setup `2.5.0`, Portable `2.5.0`, Unpacked `2.5.0.0`
  - `elo_sync_state` live befüllt: `rapid: 838 (271)`, `blitz: 895 (446)`, `bullet: 664 (74)`
  - `CloseMainWindow()` → `Exited=True`, `ExitCode=0`, **`0` Restprozesse**, **`0` Stockfish-Prozesse**, `WAL = 0`
  - `878` Partien, `42` Analysen, `4.167` Trainingskarten erhalten; **`0` Log-Fehler**
- **Live-Benchmark (`withoutmax`, temporäre DB):** `877/877` Partien in `34,7 s`, `12/12` Archive fertig, `0` Fehler, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB; 2. Lauf: `0` neu / `687` übersprungen (`2026/12` HTTP `304`), `0` Duplikate.
