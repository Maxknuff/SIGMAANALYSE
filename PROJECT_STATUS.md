# PROJECT_STATUS.md — SIGMA-ANALYSE

> **Zentrales Projektgedächtnis.** Verbindliche Quelle über den tatsächlichen Entwicklungsstand für jede neue Agent-Sitzung. Vor jeder Codeänderung vollständig lesen und mit `git status` + realem Quellcode abgleichen.

## Projektübersicht
- **Projektname:** SIGMA-ANALYSE (GitHub: `https://github.com/Maxknuff/SIGMAANALYSE`, Branch: `main`) — **nicht** `SIGMACHESS`
- **Aktuelle Programmversion:** **`2.2.0`** (veröffentlicht als GitHub-Release **`v2.2.0`** inkl. beider Windows-EXEs, Tag auf Commit `6e6101c`)
- **Aktueller Entwicklungsstand:** **`v2.2.0` vollständig abgeschlossen, getestet, smoke-getestet und auf GitHub Releases veröffentlicht.**
- **Letzte Aktualisierung:** `2026-12-27T19:16+01:00`
- **Aktuell bearbeiteter Bereich:** Keine offene Aufgabe — nächster Entwicklungsauftrag kann sauber vom Stand `v2.2.0` starten.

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
| **Release v2.2.0 (EXE + GitHub-Release)** | `[x] DONE` | Verifiziert: Installer (`105,78 MB`), Portable (`95,78 MB`), Smoke-Test bestanden, Release `v2.2.0` online |

---

## Aktuelle Aufgabe
- **Keine offene Aufgabe.** Zuletzt abgeschlossen: **`REL-003`** (`[x] DONE`) — Windows-Installer & Portable EXE `v2.2.0` gebaut, smoke-getestet und auf GitHub Releases veröffentlicht.

---

## Offene Probleme & Hinweise
- **Alte laufende Portable-EXE:** Beim Smoke-Test lief noch `SIGMA-ANALYSE-Portable-2.0.0.exe` (Commit `a1413cd`, `4 Threads / 1024 MB`, > 5.755 s CPU-Zeit). Der Nutzer sollte sie über den System-Tray beenden und danach **`v2.2.0`** starten.
- **Hinweis Vite-Chunk-Größe:** `dist-renderer/assets/index-*.js` liegt bei ~`785 kB` (gzip `234 kB`) — funktional unkritisch.
- **Keine fehlgeschlagenen Tests** (`6/6` Testdateien, `27/27` Tests grün).

---

## Letzter sicherer Fortschritt
- **Release-Commit / Tag:** `v2.2.0` → **`6e6101c`**
- **GitHub-Release:** https://github.com/Maxknuff/SIGMAANALYSE/releases/tag/v2.2.0
  - Installer (`110.921.776` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.2.0/SIGMA-ANALYSE.Setup.2.2.0.exe
  - Portable (`100.435.352` B): https://github.com/Maxknuff/SIGMAANALYSE/releases/download/v2.2.0/SIGMA-ANALYSE-Portable-2.2.0.exe
- **Verifizierter Smoke-Test (`release\win-unpacked\SIGMA-ANALYSE.exe` auf DB-Kopie):**
  - `schema_version = 4`, `sigma-analysis.db` + `.legacy-backup` erzeugt, `notifications`-Tabelle vorhanden
  - `504 / 504` Partien mit `opponent_name`-Index, `2.462` Trainingskarten, `31` Detailanalysen erhalten
  - Einstellungen migriert: `{"threads":1,"hashMb":128,"cpuLimit":10,"profile":"balanced"}`
- **Verifizierte Tests:** `typecheck` (0 Fehler), `lint` (0 Fehler), `vitest` (`6/6`, `27/27`), `dist:win` (Exit 0).

---

## Nächste Schritte (für jede neue Sitzung)
1. Bei einem neuen Auftrag zuerst `PROJECT_STATUS.md`, `PROJECT_CHECKLIST.md`, `AGENT_HANDOFF.md` & `DECISIONS.md` lesen.
2. `git status -s` prüfen und mit realem Quellcode abgleichen.
3. Optional für zukünftige Releases: Vite `manualChunks` aufteilen, um den `>500 kB`-Hinweis zu entfernen.
4. Bei jeder veröffentlichten Änderung: Version in `package.json` erhöhen, `CHANGELOG.md` ergänzen, `dist:win` bauen, smoke-testen und neues GitHub-Release inkl. `.exe` erstellen.
