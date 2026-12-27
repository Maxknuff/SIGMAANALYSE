# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.4.0`** (Build & Release `v2.4.0` in Vorbereitung; vorheriges Release: **`v2.3.0`**, Tag `0c0e5bd`)
- **Aktueller Entwicklungsstand:** **`v2.4.0` Code, Tests (`34/34`), Lint, Typecheck & Produktions-Build erfolgreich — Windows-EXEs & realer Shutdown-Smoke-Test folgen.**
- **Letzte Aktualisierung:** `2026-12-27T20:20+01:00`
- **Aktuell bearbeiteter Bereich:** `REL-005` — Windows-EXEs bauen, vollständigen Prozess-Shutdown beim Klick auf `X` testen und Release `v2.4.0` veröffentlichen.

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
| **Vollständiges Schließen über `X`** | `[~] IN_PROGRESS` | Code umgesetzt (`minimizeToTray: false` Std. + Migration `close_behavior_v240`, `performCleanShutdown`, `taskkill /T /F`, WAL-Checkpoint); EXE-Shutdown-Test folgt |
| **Professionelles GitHub-README** | `[x] DONE` | Komplett überarbeitet inkl. Badges, Feature-Tabelle, Datenschutz, Fehlerbehebung, Lizenzen & `docs/screenshots/README.md` |
| **Release v2.4.0 (EXE + GitHub-Release)** | `[~] IN_PROGRESS` | Tests (`34/34`), Lint, Typecheck & Build grün; `dist:win`, Shutdown-Smoke-Test & Release-Upload folgen |

---

## Aktuelle Aufgabe
- **`APP-001`–`APP-003` & `REL-005` (`[~] IN_PROGRESS`)**: `v2.4.0` committen, Windows-Installer & Portable EXE bauen, vollständigen Prozess-Shutdown inkl. Stockfish-Cleanup & DB-Erhalt smoke-testen und GitHub-Release `v2.4.0` veröffentlichen.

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
