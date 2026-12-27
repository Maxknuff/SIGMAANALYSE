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
- **Alle Aufgaben bis einschließlich `APP-001`–`APP-003` und `REL-005` sind abgeschlossen (`[x] DONE`).**
- Veröffentlichtes Release: **`v2.4.0`** (Tag auf `9d166d8`): https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.4.0
  - `SIGMA-ANALYSE.Setup.2.4.0.exe` (`110.935.220` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.4.0/SIGMA-ANALYSE.Setup.2.4.0.exe
  - `SIGMA-ANALYSE-Portable-2.4.0.exe` (`100.449.898` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.4.0/SIGMA-ANALYSE-Portable-2.4.0.exe

## 3. Verifizierte Ergebnisse
- `npm.cmd run typecheck` → Exit 0
- `npm.cmd run lint` → Exit 0
- `npm.cmd test` → `8/8` Dateien, **`34/34` Tests bestanden**
- `npm.cmd run dist:win` → Exit 0 (PE-Versionen: Setup `2.4.0`, Portable `2.4.0`, Unpacked `2.4.0.0`, Commit `9d166d8`)
- Shutdown-Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie): `4` Prozesse während Laufzeit → `CloseMainWindow()` → `Exited=True`, `ExitCode=0`, **`0` Restprozesse**, **`0` Stockfish-Prozesse**, `WAL = 0`, `close_behavior_v240 = "1"`, `minimizeToTray = false`, `877/41/4167` erhalten, **`0` Log-Fehler**.
- `gh release view v2.4.0` → beide `.exe`-Assets verifiziert.

## 4. Nächster konkreter Arbeitsschritt
- Keine offenen Aufgaben. Neue Entwicklungsaufträge starten sauber vom Stand `v2.4.0`.

## 6. Umgebungshinweise
- Windows, **PowerShell 5.1** (`npm.cmd`/`npx.cmd`, `;` statt `&&`).
- `gh` CLI eingeloggt als `Maxknuff`.
- Echte DB unter `%APPDATA%\SIGMA-ANALYSE\` **niemals bei Tests verändern!**
