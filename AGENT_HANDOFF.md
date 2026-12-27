# AGENT_HANDOFF.md — Wiederaufnahme für neue Agent-Sitzungen

> **Ziel:** Jede neue Agent-Sitzung ohne Gesprächsverlauf soll exakt an diesem Punkt weitermachen können.

## 1. Was wurde zuletzt gemacht?
- Update **`SIGMA-ANALYSE v2.4.0`** implementiert und unit-/build-getestet:
  - **Vollständiges Schließen über `X` (`APP-001`–`APP-003`)**: Standard `minimizeToTray: false` + einmalige Migration `close_behavior_v240`, idempotentes `performCleanShutdown()`, `checkpointWal()` beim Schließen, `stopAndKill(true)` mit `taskkill /PID ... /T /F` auf Windows, Tray-Menüeintrag „Programm vollständig beenden“, `600 ms` Sicherheitsnetz `process.exit(0)`.
  - **Zeitraumfilter (`DASH-001`–`DASH-002`)**: Doppeltes `Heute` entfernt; einziger kurzfristiger Filter ist gleitend **„Letzte 24 Stunden“** (`24h`, `48h`, `7d`, `1m`, `6m`, `1y`, `all`).
  - **Rating-Diagramme (`DASH-003`–`DASH-004`)**: Echte Zeitachse (`timestampMs`, `scale="time"`), Uhrzeiten (`DD.MM. HH:mm`), individuelle Punkte bei mehreren Partien am selben Tag, Tooltips mit Datum, Uhrzeit, Vorher-/Nachher-Rating, Delta, Gegner & Ergebnis.
  - **CP-/ACPL-Anzeige (`STAT-001`–`STAT-003`)**: Gewichteter ACPL konsequent in `CP` (mit Bauernwert-Einordnung & Tooltips) in Dashboard, Statistiken (neue KPI-Karte) & Einzelpartie — klar getrennt von Genauigkeit (`%`).
  - **Kompakte Eröffnungen (`OPEN-001`–`OPEN-003`)**: Top 8 tatsächlich gespielte Eröffnungen, Tabs (`Häufigste`, `Weiß`, `Schwarz`, `Kürzlich`, `Favoriten` mit dauerhaft gespeicherten ★-Favoriten), aufklappbare Komplettliste & einklappbares Theorie-Regal.
  - **Dokumentation (`DOC-001`–`DOC-002`)**: Professionelles `README.md` + `docs/screenshots/README.md`.
  - **Tests**: `tests/v220Features.test.ts` aktualisiert, `tests/v240Polish.test.ts` hinzugefügt.

## 2. Wo wurde aufgehört?
- **Code, Version (`2.4.0`), `CHANGELOG.md`, Projektgedächtnis, `typecheck`, `lint`, `test` (`34/34`) und `build` sind fertig.**
- **Offen:** Source-Commit + Push, `npm.cmd run dist:win`, realer Shutdown-Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie), Git-Tag `v2.4.0`, GitHub-Release mit beiden EXEs, finaler Docs-Checkpoint.

## 3. Verifizierte Ergebnisse
- `npm.cmd run typecheck` → Exit 0
- `npm.cmd run lint` → Exit 0
- `npm.cmd test` → `8/8` Dateien, **`34/34` Tests bestanden** (`5,70 s`)
- `npm.cmd run build` → Exit 0 (`dist-renderer` + `dist-electron`)

## 4. Nächster konkreter Arbeitsschritt
1. Alle Änderungen committen & auf `origin/main` pushen.
2. `npm.cmd run dist:win` ausführen (`Setup 2.4.0.exe` + `Portable-2.4.0.exe`).
3. Isolierten Shutdown-Smoke-Test auf DB-Kopie ausführen (`CloseMainWindow()` → `$p.HasExited -eq $true`, **0** verbleibende eigene Prozesse/Stockfish-Prozesse, `minimizeToTray: false`, DB & Log intakt).
4. Git-Tag `v2.4.0` setzen & pushen, GitHub-Release `v2.4.0` mit beiden EXEs veröffentlichen und via `gh release view v2.4.0` verifizieren.
5. `APP-001`–`APP-003` & `REL-005` auf `[x] DONE` setzen und finalen Checkpoint committen & pushen.

## 6. Umgebungshinweise
- Windows, **PowerShell 5.1** (`npm.cmd`/`npx.cmd`, `;` statt `&&`).
- `gh` CLI eingeloggt als `Maxknuff`.
- Echte DB unter `%APPDATA%\SIGMA-ANALYSE\` **niemals bei Tests verändern!**
