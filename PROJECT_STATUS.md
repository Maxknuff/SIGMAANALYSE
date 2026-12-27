# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.3.0`** (Quellcode verifiziert; Windows-EXEs & GitHub-Release **`v2.3.0`** in Arbeit unter `REL-004`; letztes veröffentlichtes Release noch `v2.2.0`)
- **Aktueller Entwicklungsstand:** Alle Stabilitäts-, Import-Checkpoint-, Abbruch-, Limit-Eingabe-, Logger- und Feedback-&-Diagnose-Änderungen für **`v2.3.0`** implementiert, per Unit-/Fehler-/Crash-Recovery-Suite (`30/30`) **und** live gegen die Chess.com-API (`877/877` Partien, `12/12` Archive, `0` Fehler, `0` Duplikate) verifiziert.
- **Letzte Aktualisierung:** `2026-12-27T19:44+01:00`
- **Aktuell bearbeiteter Bereich:** `REL-004` — Windows-Installer & Portable EXE `v2.3.0` bauen, smoke-testen und als GitHub-Release `v2.3.0` veröffentlichen.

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
| **Statistiken & Rating-Zeiträume** | `[x] DONE` | Rapid/Blitz/Bullet getrennt, 8 Filter (`Heute`/`24h`/`48h`/`7T`/`1M`/`6M`/`1J`/`Alle`), Elo-Zuwachs & ehrliche Analyseabdeckung über **alle** importierten Partien |
| **Sidebar, Suche, Glocke & Teilen** | `[x] DONE` | Einklappbar, SQLite-Gegnersuche, Profil-Menü, Brilliant-Glocke, HTML/PGN/PDF-Einzelpartie-Export |
| **Feedback & Diagnose (`/feedback`)** | `[x] DONE` | 9 Kategorien, automatische Diagnosedaten + Logs, Username-Schwärzung (`PLAYER_REDACTED`), Vorschau & Bestätigung, ZIP/JSON/Markdown-Export, Verlauf & Ergebnis-Import |
| **Release v2.3.0 (EXE + GitHub-Release)** | `[~] IN_PROGRESS` | Build & Release-Upload für `v2.3.0` stehen unmittelbar an (`REL-004`) |

---

## Aktuelle Aufgabe
- **ID:** `REL-004` — Quellcode `v2.3.0` committen/pushen, Windows-EXEs bauen, smoke-testen, Git-Tag `v2.3.0` setzen & GitHub-Release veröffentlichen.
- **Status:** `[~] IN_PROGRESS`
- **Bereits erledigt:**
  - `v2.3.0` komplett implementiert & verifiziert: `typecheck` (0 Fehler), `lint` (0 Fehler), `vitest` (`7/7` Dateien, `30/30` Tests inkl. 1.050-Partien-Crash-Recovery bei ~520 & HTTP `429`/`500`/`502`), `build` (Exit 0).
  - Live-Benchmark auf temporärer DB gegen Chess.com (`withoutmax`): **`877/877`** Partien in `34,7 s`, `12/12` Archive fertig, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB; 2. Lauf: `0` neu / `687` übersprungen (`2026/12` via HTTP `304`), `0` Duplikate.
- **Nächster Schritt:**
  1. `v2.3.0` committen & auf `origin/main` pushen.
  2. `npm.cmd run dist:win` ausführen.
  3. Isolierten EXE-Smoke-Test mit Kopie der realen AppData-DB durchführen (`schema_version = 5`, `.pre-v5.bak` / `.legacy-backup`, neue Tabellen, PE-Version `2.3.0`).
  4. Tag `v2.3.0` & GitHub-Release `v2.3.0` mit Installer + Portable EXE veröffentlichen & via `gh release view v2.3.0` verifizieren.
  5. `REL-004` auf `[x] DONE` setzen und finalen Dokumentations-Commit pushen.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE (`v2.0.0`):** Beim früheren Check lief auf dem PC noch `SIGMA-ANALYSE-Portable-2.0.0.exe` (Commit `a1413cd`, `backfillLimit: 500`, `4 Threads / 1024 MB`). Das erklärt maßgeblich, warum beim Nutzer weiterhin ~502–530 Partien auftraten (500 Standard + Varianten + einzelne neue Partien). Diese alte Instanz muss über den System-Tray beendet und durch **`v2.3.0`** ersetzt werden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei `786 kB` (gzip `235 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`7/7` Testdateien, `30/30` Tests grün).

---

## Letzter sicherer Fortschritt
- **Letztes verifiziertes Release:** `v2.2.0` (`6e6101c`, Docs `8b705d0`).
- **Aktueller Stand vor `v2.3.0`-Commit:** Alle `v2.3.0`-Änderungen lokal geprüft (`typecheck`, `lint`, `30/30` Tests, `build`, Live-Benchmark `877/877`).
