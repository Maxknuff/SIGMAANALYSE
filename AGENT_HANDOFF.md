# AGENT_HANDOFF.md — Wiederaufnahme für neue Agent-Sitzungen

> **Ziel:** Jede neue Agent-Sitzung ohne Gesprächsverlauf soll exakt an diesem Punkt weitermachen können.

## 1. Was wurde zuletzt gemacht?
- Kritischer Bugfix **`SIGMA-ANALYSE v2.5.1`** (`BUG-001`–`BUG-009`):
  - **Live reproduzierte Ursache**: Chess.com's JSON-Archiv `/games/2026/12` (191 Partien) hing hinter dem offiziellen PGN-Archiv `/games/2026/12/pgn` (192 Partien inkl. `withoutMax` vs. `tymon301017`) zurück!
  - `electron/chesscomClient.ts`: Neuer offizieller `/pgn`-Abgleich (`parseMonthlyPgnArchiveToRawGames` + `fetchMonthlyPgnArchiveGames`) bei `update`/`latest`-Prüfungen des aktuellen Monats (auch bei JSON `HTTP 304`), `forceRefresh: true` umgeht bedingte ETag-Header bei manuellen Klicks, ehrliche Archiv-Diagnosemeldungen statt *„Gesamthistorie vollständig synchronisiert“*.
  - `electron/database.ts`: Endpoint-übergreifender Duplikatschutz (`findMatchingDuplicateGameId`) verhindert doppelte Einträge zwischen `cc:<numeric>`, `cc:<uuid>` und `pgn:<hash>` über ID/URL + Spieler/Zeitkontrolle/Zeitfenster/Zug-Fingerprint.
  - `electron/backgroundWorker.ts` & `electron/main.ts` & `src/components/providers/DesktopProvider.tsx` & `src/types/ipc.ts`: Beide Buttons (**„Profil aktualisieren“** & **„Neue Partien prüfen“**) nutzen nun denselben Sync-Dienst (`checkNewGamesFromChessCom(false, false, true)`). Neue Partien werden **unabhängig von Elo-Änderungen** erkannt & sofort priorisiert eingereiht. Zudem Shutdown-Guard im `startLoop()`-`catch`.
  - Neue Testsuite: `tests/v251SyncBugfix.test.ts`.

## 2. Wo wurde aufgehört?
- **Alle Aufgaben bis einschließlich `BUG-001`–`BUG-010` sind abgeschlossen (`[x] DONE`).**
- Veröffentlichtes Release: **`v2.5.1`** (Tag auf `5a04971`): https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.5.1
  - `SIGMA-ANALYSE.Setup.2.5.1.exe` (`110.940.383` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.1/SIGMA-ANALYSE.Setup.2.5.1.exe
  - `SIGMA-ANALYSE-Portable-2.5.1.exe` (`100.445.525` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.1/SIGMA-ANALYSE-Portable-2.5.1.exe

## 3. Verifizierte Ergebnisse
- `npm.cmd run typecheck` → Exit 0
- `npm.cmd run lint` → Exit 0
- `npm.cmd test` → `10/10` Dateien, **`40/40` Tests bestanden** (`6,38 s`)
- `npm.cmd run dist:win` → Exit 0 (PE-Versionen: Setup `2.5.1`, Portable `2.5.1`, Unpacked `2.5.1.0`, Commit `5a04971`)
- Live-Proof & E2E-EXE-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie ohne `tymon301017`):
  - Trotz JSON `HTTP 304`: `2026-12: JSON 304, aber 1 neue Partie(n) über offizielles PGN-Archiv gefunden!`
  - `879 → 880` Partien (`cc:https://www.chess.com/game/live/94b37aee-0231-11f2-abce-4e823d01000f`), eingereiht mit **`phase: 1, priority: 3500`**.
  - Dedup-Prüfung: `0` Duplikate zwischen `cc:<numeric>`, `cc:<uuid>` und `pgn:<hash>`.
  - Shutdown: `ExitCode=0`, **`0` Restprozesse**, **`0` Stockfish-Prozesse**, `WAL = 0`, **`0` Log-Fehler**.
- `gh release view v2.5.1` → beide `.exe`-Assets verifiziert.

## 4. Nächster konkreter Arbeitsschritt
- Keine offenen Aufgaben. Neue Entwicklungsaufträge starten sauber vom Stand `v2.5.1`.

## 6. Umgebungshinweise
- Windows, **PowerShell 5.1** (`npm.cmd`/`npx.cmd`, `;` statt `&&`).
- `gh` CLI eingeloggt als `Maxknuff`.
- Echte DB unter `%APPDATA%\SIGMA-ANALYSE\` **niemals bei Tests verändern!**
