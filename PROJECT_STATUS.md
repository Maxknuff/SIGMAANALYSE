# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.3.0`** (veröffentlicht als GitHub-Release **`v2.3.0`** inkl. beider Windows-EXEs, Tag auf Commit `0c0e5bd`)
- **Aktueller Entwicklungsstand:** **`v2.3.0` vollständig abgeschlossen, getestet (`30/30`), live getestet (`877/877`), smoke-getestet und auf GitHub Releases veröffentlicht.**
- **Letzte Aktualisierung:** `2026-12-27T19:52+01:00`
- **Aktuell bearbeiteter Bereich:** Keine offene Aufgabe — nächster Entwicklungsauftrag startet sauber vom Stand `v2.3.0`.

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
| **Release v2.3.0 (EXE + GitHub-Release)** | `[x] DONE` | Verifiziert: Installer (`105,79 MB`), Portable (`95,79 MB`), Smoke-Test bestanden, Release `v2.3.0` online |

---

## Aktuelle Aufgabe
- **Keine offene Aufgabe.** Zuletzt abgeschlossen: **`REL-004`** (`[x] DONE`) — Windows-Installer & Portable EXE **`v2.3.0`** gebaut, smoke-getestet und auf GitHub Releases veröffentlicht.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE (`v2.0.0`):** Vor dem Start von **`v2.3.0`** bitte die alte Instanz über den System-Tray beenden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei `786 kB` (gzip `235 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`7/7` Testdateien, `30/30` Tests grün).

---

## Letzter sicherer Fortschritt
- **Release-Commit / Tag:** `v2.3.0` → **`0c0e5bd`**
- **GitHub-Release:** https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.3.0
  - Installer (`110.932.972` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.3.0/SIGMA-ANALYSE.Setup.2.3.0.exe
  - Portable (`100.445.793` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.3.0/SIGMA-ANALYSE-Portable-2.3.0.exe
- **Verifizierter Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf Kopie der echten DB):**
  - `schema_version = 5`, `sigma-analysis.db` + `.legacy-backup` + `logs\sigma-analyse.log` erzeugt
  - Alle Tabellen vorhanden (`import_archives`, `import_errors`, `import_state`, `feedback_reports`, `notifications`)
  - `877 / 877` Partien mit `opponent_name`-Index, `4.167` Trainingskarten, `39` Detailanalysen erhalten
  - Einstellungen migriert: `{"threads":1,"hashMb":128,"cpuLimit":10,"profile":"balanced","importMode":"all"}`
- **Live-Benchmark (`withoutmax`, temporäre DB):** `877/877` Partien in `34,7 s`, `12/12` Archive fertig, `0` Fehler, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB; 2. Lauf: `0` neu / `687` übersprungen (`2026/12` HTTP `304`), `0` Duplikate.
