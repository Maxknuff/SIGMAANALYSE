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
- **`BUG-001`–`BUG-009`, `typecheck`, `lint`, `test` (`10/10` Dateien, `40/40` Tests) und Live-Proof (`withoutMax vs tymon301017` erkannt & importiert, 2. Lauf `0` Duplikate) sind bestanden.**
- **Offen (`BUG-010`):** Commit & Push, `npm.cmd run dist:win`, Smoke-Test, Git-Tag `v2.5.1`, GitHub-Release mit beiden EXEs, finaler Docs-Checkpoint.

## 3. Verifizierte Ergebnisse
- `npm.cmd run typecheck` → Exit 0
- `npm.cmd run lint` → Exit 0
- `npm.cmd test` → `10/10` Dateien, **`40/40` Tests bestanden** (`6,38 s`)
- Live-Proof (DB-Kopie ohne `pgn:b84ecfa0`):
  - Lauf 1: **`1 neue Partie erkannt und importiert`** (`cc:https://www.chess.com/game/live/94b37aee-0231-11f2-abce-4e823d01000f`, `withoutMax vs tymon301017`, `903 vs 875`, `blitz`, `82 Plies`, `hasPgn: true`).
  - Lauf 2: `0 neu / 193 vorh.`, `statusReason: "up_to_date"`, `DB final count: 879`.

## 4. Nächster konkreter Arbeitsschritt
1. Alle Änderungen committen & auf `origin/main` pushen.
2. `npm.cmd run dist:win` ausführen (`Setup 2.5.1.exe` + `Portable-2.5.1.exe`).
3. Isolierten Smoke-Test auf DB-Kopie ausführen.
4. Git-Tag `v2.5.1` setzen & pushen, GitHub-Release `v2.5.1` mit beiden EXEs veröffentlichen und verifizieren.
5. `BUG-010` auf `[x] DONE` setzen und finalen Checkpoint committen & pushen.

## 6. Umgebungshinweise
- Windows, **PowerShell 5.1** (`npm.cmd`/`npx.cmd`, `;` statt `&&`).
- `gh` CLI eingeloggt als `Maxknuff`.
- Echte DB unter `%APPDATA%\SIGMA-ANALYSE\` **niemals bei Tests verändern!**
