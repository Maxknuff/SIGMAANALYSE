# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.2.0`** (Quellcode committet & gepusht als `6e6101c`; letztes veröffentlichtes GitHub-Release mit EXE noch `v2.1.0` / `cb4a1cd`)
- **Aktueller Entwicklungsstand:** `v2.2.0` Quellcode fertig & verifiziert (`typecheck`, `lint`, `27/27` Tests, Produktionsbuild grün). **Windows-EXEs v2.2.0** (`npm.cmd run dist:win`) laufen gerade im Hintergrund bzw. warten auf Smoke-Test & GitHub-Release-Upload.
- **Letzte Aktualisierung:** `2026-12-27T19:13+01:00`
- **Aktuell bearbeiteter Bereich:** `REL-003` (Windows-Build v2.2.0, Smoke-Test, Git-Tag `v2.2.0`, GitHub-Release mit beiden `.exe`-Dateien) & `DOC-001` (dauerhaftes Projektgedächtnis).

---

## Gesamtfortschritt

| Bereich | Status | Zusammenfassung |
| --- | --- | --- |
| **Desktop-Grundlage (Electron 40 + React 19 + Vite)** | `[x] DONE` | Vollständig lokal auf Windows, System-Tray, Single-Instance, Dark/Light/System Mode, Code-Splitting |
| **Zentrale SQLite-Datenbank (`sigma-analysis.db`)** | `[x] DONE` | Schema `v4`, WAL, automatisches Backup vor Migration, `pgn_hash`, `opponent_name`-Index, `notifications` |
| **Stockfish-19-Integration & CPU-Drosselung** | `[x] DONE` | Nativer Auto-Installer (`98,3 MB`), UCI-Diagnose, `1 Thread`, `128 MB`, `PRIORITY_LOW`, Duty-Cycle-Limit `10 %` |
| **Vollständiger Chess.com-Import (ohne 500-Limit)** | `[x] DONE` | Alle Monatsarchive in **9er-Blöcken**, inkrementell, ETag/304/429, Catch-up bei ≥ 9 neuen Partien |
| **Top-10-Analyselogik** | `[x] DONE` | P1 neueste Partie, P2 restliche 9 (Detailanalyse, MultiPV ≥ 2); ältere Analysen bleiben erhalten |
| **Brilliant-Erkennung** | `[x] DONE` | Optimierte Opfererkennung (Weiß & Schwarz), Highlight-Karte, Negativkontrollen getestet |
| **Statistiken & Rating-Zeiträume** | `[x] DONE` | Rapid/Blitz/Bullet getrennt, 8 Filter (`Heute` vs. `24h`, `48h`, `7T`, `1M`, `6M`, `1J`, `Alle`), Elo-Zuwachs & ehrliche Analyseabdeckung |
| **Einklappbare Sidebar, Suche & Profil-Menü** | `[x] DONE` | Einklappbar, Mobile-Drawer, Live-SQLite-Gegnersuche, Profil-Menü unten |
| **Benachrichtigungsglocke & Brilliant-Alerts** | `[x] DONE` | Persistente, deduplizierte `notifications`, Klick öffnet `/games/:id?ply=N`, optionale Windows-Toasts |
| **Analyse teilen (HTML / PGN / PDF)** | `[x] DONE` | Datenschutzfreundlicher Einzelpartie-Export (offline SVG-Brett, annotiertes PGN, PDF) |
| **Eröffnungen & Training** | `[x] DONE` | Gecachte Eröffnungsdetails (`23 ms`) mit interaktivem Beispielbrett; paginiertes Training (`6,7 ms`, 2.340+ Karten) |
| **Dauerhaftes Projektgedächtnis** | `[x] DONE` | `PROJECT_STATUS.md`, `PROJECT_CHECKLIST.md`, `AGENT_HANDOFF.md`, `DECISIONS.md` angelegt |
| **Release v2.2.0 (EXE + GitHub-Release)** | `[~] IN_PROGRESS` | Build (`task-656`) läuft; danach Smoke-Test, Git-Tag `v2.2.0`, Upload beider EXEs auf GitHub Releases |

---

## Aktuelle Aufgabe
- **ID:** `REL-003` — Windows-Installer & Portable EXE für `v2.2.0` bauen, smoke-testen und als GitHub-Release `v2.2.0` veröffentlichen.
- **Status:** `[~] IN_PROGRESS`
- **Bereits erledigt:**
  - `v2.2.0`-Quellcode vollständig implementiert, geprüft (`tsc`, `eslint`, `vitest` 27/27, `vite build`, `build:electron`) und als Commit `6e6101c` auf `origin/main` gepusht.
  - `CHANGELOG.md` und `PROJECT_PLAN.md` aktualisiert.
  - Live-Check gegen Chess.com-API für `withoutmax`: **`877` Partien** (`873` Standard + `4` Varianten über 12 Monatsarchive).
  - Projektgedächtnis-Dateien (`PROJECT_STATUS.md`, `PROJECT_CHECKLIST.md`, `AGENT_HANDOFF.md`, `DECISIONS.md`) angelegt.
- **Gerade aktiv:** Hintergrundbuild `npm.cmd run dist:win` (`release\SIGMA-ANALYSE Setup 2.2.0.exe` + `release\SIGMA-ANALYSE-Portable-2.2.0.exe`).
- **Was fehlt noch:**
  1. Abschluss von `npm.cmd run dist:win` abwarten (oder falls abgebrochen: neu ausführen).
  2. Isolierten Smoke-Test der gebauten `release\win-unpacked\SIGMA-ANALYSE.exe` auf einer Kopie der echten DB ausführen (`schema_version = 4`, `.pre-v4.bak`, `502` Altpartien, `2.340` Trainingskarten, `notifications`-Tabelle).
  3. PE-Version prüfen (`2.2.0`).
  4. Git-Tag `v2.2.0` auf den aktuellen Commit setzen & pushen.
  5. `gh release create v2.2.0 "release\SIGMA-ANALYSE Setup 2.2.0.exe" "release\SIGMA-ANALYSE-Portable-2.2.0.exe" --repo Maxknuff/SIGMAANALYSE --title "SIGMA-ANALYSE v2.2.0" --notes-file CHANGELOG.md`.
  6. Upload & Download-URLs via `gh release view v2.2.0` verifizieren.
  7. `PROJECT_STATUS.md`, `PROJECT_CHECKLIST.md` (`REL-003` -> `[x] DONE`) und `AGENT_HANDOFF.md` abschließend aktualisieren & committen/pushen.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE:** Beim früheren Audit lief noch `SIGMA-ANALYSE-Portable-2.0.0.exe` (Commit `a1413cd`, `4 Threads / 1024 MB`, > 5.755 s CPU-Zeit). Der Nutzer sollte sie vor dem Start von `v2.2.0` über den System-Tray beenden.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` ist ca. `785 kB` (gzip `234 kB`) — funktional unkritisch, nur Hinweis beim Build.
- **Keine fehlgeschlagenen Tests** (`6/6` Testdateien, `27/27` Tests grün).

---

## Letzter sicherer Fortschritt
- **Commit auf `origin/main`:** `6e6101c` (`feat: v2.2.0 - unlimited Chess.com import (9-game blocks), Top-10 analysis, timeframe stats, collapsible sidebar, opponent search, notifications & share export`)
- **Letztes verifiziertes GitHub-Release mit EXEs:** **`v2.1.0`** (`cb4a1cd`) — https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.1.0
- **Letzte verifizierte Testläufe:**
  - `npm.cmd run typecheck` → Exit 0
  - `npm.cmd run lint` → Exit 0
  - `npm.cmd test` → `6/6` Dateien, `27/27` Tests bestanden (`5,10 s`)
  - `npm.cmd run build` → Exit 0

---

## Nächste Schritte (für jede neue Sitzung)
1. Prüfe `Get-ChildItem release -Filter "*2.2.0*.exe"` und `git status -s`.
2. Falls die beiden `2.2.0`-EXEs noch nicht fertig gebaut sind, starte `npm.cmd run dist:win`.
3. Führe den isolierten Smoke-Test auf einer Temp-Kopie von `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` (bzw. `sigma-analysis.db`) aus.
4. Erstelle & pushe Tag `v2.2.0` und veröffentliche das GitHub-Release `v2.2.0` mit beiden `.exe`-Assets.
5. Setze `REL-003` in `PROJECT_CHECKLIST.md` auf `[x] DONE` und aktualisiere `PROJECT_STATUS.md` + `AGENT_HANDOFF.md`, dann committen & pushen.
