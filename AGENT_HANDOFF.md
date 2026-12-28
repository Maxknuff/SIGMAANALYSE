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
- **`typecheck`, `lint` und `test` (`10/10` Dateien, `41/41` Tests) sind grün.**
- **Offen (`BUG-011`):** Commit & Push, `npm.cmd run dist:win`, Smoke-Test, Git-Tag `v2.5.2`, GitHub-Release mit beiden EXEs, finaler Docs-Checkpoint.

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
