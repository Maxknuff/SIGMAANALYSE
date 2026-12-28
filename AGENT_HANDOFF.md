# AGENT_HANDOFF.md — Wiederaufnahme für neue Agent-Sitzungen

> **Ziel:** Jede neue Agent-Sitzung ohne Gesprächsverlauf soll exakt an diesem Punkt weitermachen können.

## 1. Was wurde zuletzt gemacht?
- Update **`SIGMA-ANALYSE v2.5.2`** (`BUG-011`):
  - **Live-Diagnose `2026-12-28 15:50 CET`**: `withoutmax` ist zu 100 % synchron (`883` Partien, alle `195` Dezember-Partien bis `Artemis_00228` `2026-12-27T20:47:45Z`). Chess.com's Cloudflare-Cache lieferte live **`cf-cache-status: HIT`, `age: 1472s` (~24,5 Min.)** auf `/stats` und `/profile` trotz `Cache-Control: no-cache` und Query-Parametern!
  - `electron/backgroundWorker.ts`: `activeSyncPromise` (kein stilles `null` bei parallelem Klick); `onEloPollTick` / `pollRatingsForChanges` laufen jetzt auch bei pausierter Stockfish-Analyse.
  - `electron/eloWatcher.ts`: `ELO_POLL_INTERVAL_MS` von `90s` auf **`60s`**.
  - `electron/chesscomClient.ts`: Immer die neuesten 20 Partien aus `/pgn` gegen JSON prüfen (auch bei gleicher Partienzahl) + HTTP-`Age`-Header (`apiCacheAgeSeconds`) ehrlich in `diagnosticMessage` ausweisen.
  - `electron/main.ts`, `src/types/ipc.ts`, `src/components/providers/DesktopProvider.tsx`: `refreshProfile` gibt `{ profile, sync }` zurück und zeigt das echte Ergebnis im Toast an.
  - `tests/v251SyncBugfix.test.ts`: Neuer Test für `Age`-Header & `/pgn`-Fund bei gleicher Anzahl.

## 2. Wo wurde aufgehört?
- **Alle Aufgaben bis einschließlich `BUG-011` sind abgeschlossen (`[x] DONE`).**
- Veröffentlichtes Release: **`v2.5.2`** (Tag auf `411c58f`): https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.5.2
  - `SIGMA-ANALYSE.Setup.2.5.2.exe` (`110.940.685` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.2/SIGMA-ANALYSE.Setup.2.5.2.exe
  - `SIGMA-ANALYSE-Portable-2.5.2.exe` (`100.438.674` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.5.2/SIGMA-ANALYSE-Portable-2.5.2.exe

## 3. Verifizierte Ergebnisse
- `npm.cmd run typecheck` → Exit 0
- `npm.cmd run lint` → Exit 0
- `npm.cmd test` → `10/10` Dateien, **`41/41` Tests bestanden** (`7,66 s`)
- `npm.cmd run dist:win` → Exit 0 (PE-Versionen: Setup `2.5.2`, Portable `2.5.2`, Unpacked `2.5.2.0`, Commit `411c58f`)
- Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie ohne `Artemis_00228`): `2026-12: JSON 304, aber 1 neue Partie(n) über offizielles PGN-Archiv gefunden!` → `884` Partien, `phase: 1, priority: 3500`, `ExitCode=0`, `0` Restprozesse, `WAL = 0`, `0` Log-Fehler.
- `gh release view v2.5.2` → beide `.exe`-Assets verifiziert.

## 4. Nächster konkreter Arbeitsschritt
- Keine offenen Aufgaben. Neue Entwicklungsaufträge starten sauber vom Stand `v2.5.2`.

## 6. Umgebungshinweise
- Windows, **PowerShell 5.1** (`npm.cmd`/`npx.cmd`, `;` statt `&&`).
- `gh` CLI eingeloggt als `Maxknuff`.
- Echte DB unter `%APPDATA%\SIGMA-ANALYSE\` **niemals bei Tests verändern!**
