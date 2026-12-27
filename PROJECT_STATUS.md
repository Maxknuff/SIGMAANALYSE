# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.4.0`** (veröffentlicht als GitHub-Release **`v2.4.0`** inkl. beider Windows-EXEs, Tag auf Commit `9d166d8`)
- **Aktueller Entwicklungsstand:** **`v2.4.0` vollständig abgeschlossen, getestet (`34/34`), Shutdown-smoke-getestet (`0` Restprozesse, `0` Log-Fehler) und auf GitHub Releases veröffentlicht.**
- **Letzte Aktualisierung:** `2026-12-27T20:34+01:00`
- **Aktuell bearbeiteter Bereich:** Keine offene Aufgabe — nächster Entwicklungsauftrag startet sauber vom Stand `v2.4.0`.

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
| **Release v2.4.0 (EXE + GitHub-Release)** | `[x] DONE` | Verifiziert: Installer (`110.935.220` B), Portable (`100.449.898` B), Shutdown-Smoke-Test bestanden, Release `v2.4.0` online |

---

## Aktuelle Aufgabe
- **Keine offene Aufgabe.** Zuletzt abgeschlossen: **`APP-001`–`APP-003` & `REL-005`** (`[x] DONE`) — **`v2.4.0`** gebaut, Shutdown-smoke-getestet und auf GitHub Releases veröffentlicht.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE (`v2.0.0`):** Vor dem Start von **`v2.3.0`** bitte die alte Instanz über den System-Tray beenden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei `786 kB` (gzip `235 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`7/7` Testdateien, `30/30` Tests grün).

---

## Letzter sicherer Fortschritt
- **Release-Commit / Tag:** `v2.4.0` → **`9d166d8`** (Feature-Commit: `d308fd1` + Shutdown-Teardown-Fix: `9d166d8`)
- **GitHub-Release:** https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.4.0
  - Installer (`110.935.220` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.4.0/SIGMA-ANALYSE.Setup.2.4.0.exe
  - Portable (`100.449.898` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.4.0/SIGMA-ANALYSE-Portable-2.4.0.exe
- **Verifizierter Shutdown-Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf Kopie der echten DB):**
  - PE-Versionen: Setup `2.4.0`, Portable `2.4.0`, Unpacked `2.4.0.0`
  - Während Laufzeit: `4` eigene `SIGMA-ANALYSE.exe`-Prozesse; nach `CloseMainWindow()` (`WM_CLOSE` = `X`): `Exited=True`, `ExitCode=0`, **`0` verbleibende eigene Prozesse**, **`0` verbleibende Stockfish-Prozesse**
  - `WAL size after exit: 0`, `close_behavior_v240: "1"`, `minimizeToTray: false`, `1 Thread / 128 MB / 10 % CPU / importMode: "all"`
  - `877 / 877` Partien, `41` Analysen, `4.167` Trainingskarten vollständig erhalten
  - Log (`logs/sigma-analyse.log`): `[INFO] [startup]` & `[INFO] [shutdown] ... (window_close_x)`, **`0` Fehler / `0` Unhandled Rejections**
- **Live-Benchmark (`withoutmax`, temporäre DB):** `877/877` Partien in `34,7 s`, `12/12` Archive fertig, `0` Fehler, `138 MB` RSS / `35 MB` Heap, `8,07 MB` DB; 2. Lauf: `0` neu / `687` übersprungen (`2026/12` HTTP `304`), `0` Duplikate.
