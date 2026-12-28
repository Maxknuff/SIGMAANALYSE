# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.5.2`** (veröffentlicht als GitHub-Release **`v2.5.2`** inkl. beider Windows-EXEs, Tag auf Commit `411c58f`)
- **Aktueller Entwicklungsstand:** **`v2.5.2` vollständig abgeschlossen, getestet (`41/41`), in der kompilierten EXE live verifiziert (`JSON 304 → PGN-Fund Artemis_00228 → Import + Priorität 3500`, `ExitCode=0`, `0` Restprozesse, `WAL = 0`, `0` Log-Fehler) und auf GitHub Releases veröffentlicht.**
- **Letzte Aktualisierung:** `2026-12-28T16:04+01:00`
- **Aktuell bearbeiteter Bereich:** Keine offene Aufgabe — nächster Entwicklungsauftrag startet sauber vom Stand `v2.5.2`.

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
| **Bugfix Chess.com-Partienerkennung (`v2.5.1`–`v2.5.2`)** | `[x] DONE` | Verifiziert: Installer (`110.940.685` B), Portable (`100.438.674` B), Live-Smoke-Test bestanden, Release `v2.5.2` online |

---

## Aktuelle Aufgabe
- **Keine offene Aufgabe.** Zuletzt abgeschlossen: **`BUG-011`** (`[x] DONE`) — **`v2.5.2`** gebaut, live smoke-getestet und auf GitHub Releases veröffentlicht.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE (`v2.0.0`):** Vor dem Start von **`v2.3.0`** bitte die alte Instanz über den System-Tray beenden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei `786 kB` (gzip `235 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`7/7` Testdateien, `30/30` Tests grün).

---

## Letzter sicherer Fortschritt
- **Release-Commit / Tag:** `v2.5.2` → **`411c58f`**
- **GitHub-Release:** https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.5.2
  - Installer (`110.940.685` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.2/SIGMA-ANALYSE.Setup.2.5.2.exe
  - Portable (`100.438.674` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.2/SIGMA-ANALYSE-Portable-2.5.2.exe
- **Verifizierter Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie ohne `Artemis_00228`):**
  - PE-Versionen: Setup `2.5.2`, Portable `2.5.2`, Unpacked `2.5.2.0`
  - `2026-12: JSON 304, aber 1 neue Partie(n) über offizielles PGN-Archiv gefunden!` → **`884` Partien**, eingereiht mit **`phase: 1, priority: 3500`**
  - Shutdown: `ExitCode=0`, **`0` Restprozesse**, `WAL = 0`, **`0` Log-Fehler**
- **Live-Benchmark (`withoutmax`, temporäre DB):** `877/877` Partien in `34,7 s`, `12/12` Archive fertig, `0` Fehler, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB; 2. Lauf: `0` neu / `687` übersprungen (`2026/12` HTTP `304`), `0` Duplikate.
