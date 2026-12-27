# PROJECT_PLAN.md — SIGMA-ANALYSE Performance-Update, Ressourcenoptimierung & Funktionsreparaturen

> Stand: 2026-12-27 | Repository: `Maxknuff/SIGMAANALYSE` (nicht `SIGMACHESS`) | Ziel: Drastisch geringere CPU-Last (~5–10 % Standard), blitzschnelles Training ohne Einfrieren (alle **2.340** vorhandenen Positionen erhalten), schnelle gecachte Eröffnungsdetails mit interaktiven Beispielzügen, 3-Phasen-Analysewarteschlange (letzte 5 zuerst → 500 schnell → vertiefend) ohne Duplikate, Erhalt von Chess960/Varianten und unverändertem Dashboard.

---

## Gemessene Ausgangswerte (Vorher-Baseline auf diesem PC)

Hardware: **8 logische CPU-Kerne**, **31,9 GB RAM**, echte Datenbank `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` (`4,53 MB`):
- **Datenbestand:** `502` Partien (`500` `chess`, `2` `oddschess`), `4` fertige Analysen, `500` Einträge in `analysis_queue`, **`2.340` Trainingspositionen** (`1,35 MB JSON`).
- **Vorher-Einstellungen in SQLite:** `resourceProfile: "balanced"`, `engineThreads: 4`, `engineHashMb: 1024`, `engineDepth: 14`, `multiPv: 3`.
- **Vorher Stockfish 19 (`4 Threads, MultiPV 3, Tiefe 14, 1024 MB Hash`):** `1.423 ms` pro Stellung, `100 %` System-CPU-Spitzen, **keine Prozessprioritäts-Absenkung**, **keine echte CPU-Begrenzung**.
- **Vorher `getTrainingDiagnostics()` / `buildTrainerDataFromGames()`:** **`21.398,5 ms` (21,4 Sekunden)** synchrones Blockieren des Electron-Main-Threads beim Öffnen des Trainings!
- **Vorher Eröffnungsdetail-Klick (*Skandinavische Verteidigung*, 140 Partien):** **`5.325,3 ms` (5,3 Sekunden)** synchrones `chess.js`-Re-Parsing auf dem React-UI-Thread!
- **Vorher reiner SQLite-Lesezugriff:** `23,6 ms` (alle Spiele) bzw. `2,24 ms` (1 Trainingskarte paginiert) → Ursache war also rein ineffizientes Parsing, fehlendes Caching & vollständiges Laden aller 2.340 Karten!

---

## 1. Performance-Analyse (Root-Cause)
- [x] Vollständige Analyse von `backgroundWorker.ts`, `stockfishEngine.ts`, `database.ts`, `main.ts`, `TrainingPage.tsx`, `OpeningsPage.tsx`.
- [x] Reale DB- & Stockfish-19-Baseline auf `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` gemessen.
- [x] Alle Hauptursachen eindeutig identifiziert:
  1. 4 Threads + MultiPV 3 + Depth 14 ohne CPU-Begrenzung / ohne `PRIORITY_LOW`.
  2. `os.cpus()` zeigte systemweite CPU als Stockfish-Auslastung an.
  3. Alle 500 Partien sofort mit schwerer Tiefe eingereiht; fehlende Trennung `quick` vs `deep`.
  4. `getTrainingDiagnostics()` parste synchron 502 PGNs (21,4 s Freeze!) + `TrainingPage` lud alle 2.340 Karten gleichzeitig.
  5. `OpeningsPage` parste beim Klick alle PGNs synchron neu (5,3 s Freeze!) + fehlte interaktive Zug-für-Zug-Beispielnavigation.
  6. `refreshAllData()` lud bei jedem fertigen Spiel alle 502 Spiele + 400 Queue-Einträge neu via IPC.

## 2. CPU-Optimierung
- [x] Stockfish-Prozesspriorität unter Windows/Node absenken (`os.setPriority(pid, PRIORITY_LOW)`).
- [x] Echter **Duty-Cycle-CPU-Governor** (`cpuLimitPercent` auf Basis der logischen Kerne & Threads — begrenzt ausschließlich den Stockfish-Prozess, nie die UI!).
- [x] Echte Messung der **Stockfish-Prozess-CPU** (getrennt nach Gesamt-PC-% und Einzelkern-%), kein falscher `os.cpus()`-Ersatzwert, kein Polling im Leerlauf.
- [x] 4 verständliche Ressourcenprofile:
  - **Energiesparend (`quiet`):** 1 Thread, `cpuLimitPercent = 5 %`, konservativer Hash (`64 MB`).
  - **Ausgewogen (`balanced`, Standard):** 1 Thread, **`cpuLimitPercent = 10 %`**, konservativer Hash (`128 MB`).
  - **Schnell (`fast`):** bis 2 Threads, `cpuLimitPercent = 25 %`.
  - **Maximal (`max`):** alle verfügbaren Kerne (N-1), unbegrenzt (`100 %`, nur explizit wählbar).
- [x] Eigener CPU-Grenzwert (Slider 5–100 %) in den Einstellungen.
- [x] Live-Engine (`evaluatePositionLive`) beendet sich nach 30 s Leerlauf automatisch.

## 3. Stockfish-Konfiguration
- [x] Standardmäßig **1 Thread**, **128 MB** Hash, `MultiPV 1` für Erst-Analyse (`quick`).
- [x] Optionale `UCI_Chess960`-Aktivierung für Chess960-Partien eingebaut.
- [x] Sauberes Beenden aller Kindprozesse bei Pause, Leerlauf und Exit.
- [x] Verlustfreie Migration bestehender DB von `4 Threads / 1024 MB` auf `1 Thread / 128 MB / ≤ 10 % CPU` verifiziert (`109,2 ms`).

## 4. Überarbeitung der Analysewarteschlange
- [x] Nur 1 aktiver Analysejob gleichzeitig, paginierte SQLite-Abfragen (`40` Einträge statt `400`).
- [x] Fortschrittsanzeige gedrosselt (max. 1× alle 2 Sekunden in SQLite).
- [x] `onDataChanged(reason)` lädt gezielt nach statt blind `refreshAllData()` mit 502 Spielen + 400 Queue-Einträgen.
- [x] Saubere Pause/Fortsetzen/Abbruch/Neustart-Wiederherstellung.

## 5. Priorisierung der letzten fünf Partien (3-Phasen-System)
- [x] **Phase 1 (höchste Priorität):** Neueste **5 Partien** zuerst mit **Schnell-/Erst-Analyse (`quick`)** (`1 Thread`, `Tiefe 10`, `MultiPV 1`).
- [x] **Phase 2 (normale Priorität):** Restliche bis zu **500** geeignete Partien schrittweise mit `quick`.
- [x] **Phase 3 (niedrige Priorität):** Vertiefende Analyse (`deep`: `Tiefe 15`, `MultiPV 3`) nachrangig für besonders relevante Partien.

## 6. Schrittweise Analyse der letzten 500 Partien
- [x] Kleine Batches über SQLite-Indizes; kein Voll-RAM-Load.
- [x] Fortschritt (`quickDoneCount`, `deepDoneCount`, `pendingQuickCount`, `pendingDeepCount`) getrennt ausgewiesen.

## 7. Vermeidung doppelter Analysen (`quick` & `deep`)
- [x] SQLite-Tabellen `analyses` & `analysis_queue` verlustfrei auf zusammengesetzten Primärschlüssel `(game_id, profile)` migriert (`4` vorhandene Analysen als `deep` erhalten!).
- [x] Stabile Duplikatprüfung vor jedem Queue-Insert & direkt vor Ausführung.
- [x] Eindeutige Badges (**Schnell-Analyse** vs. **Vertiefende Analyse**) in Partienliste, Partieansicht & Warteschlange.

## 8. Training und Datenbankabfragen (2.340+ Positionen blitzschnell!)
- [x] **Alle 2.340 bestehenden Trainingspositionen bleiben vollständig erhalten!**
- [x] Zusätzliche skalare Spalten (`ply`, `cp_loss`, `attempts`, `successes`) & Indizes auf `trainer_cards`.
- [x] Paginierte DB-Abfragen: `getTrainerStats()` (reines SQL `COUNT(*)`) & `getTrainerCardsPage(limit=15)` (**`6,71 ms`** statt **`21.398,5 ms`**!).
- [x] Persistent in SQLite gecachte Diagnose (lazy geladen, kein 21,4 s Main-Thread-Freeze mehr!).
- [x] Cleanup beim Verlassen der Trainingsseite (`stopLiveEval`).

## 9. Ladezeiten und Speichernutzung
- [x] `DesktopProvider`: entkoppelt, keine redundanten Full-Reloads.
- [x] Code-Splitting (`React.lazy` + `Suspense`) in `src/App.tsx`.

## 10. Eröffnungsdetails und Beispielpartien
- [x] Persistenter SQLite-Cache `opening_stats_cache` (`0,03 ms` warm!) + `getOpeningDetail()` mit `opening_seq`/schneller Regex-Extraktion (**`23,22 ms`** statt **`5.325,3 ms`** für 140 Partien!).
- [x] **Interaktives Beispielbrett** im Eröffnungsmodal mit **Start / Zurück / Vorwärts / Ende-Navigation** & deutscher Zug-für-Zug-Erklärung.
- [x] Klare Trennung zwischen **Theoriebeispiel** und **deinen eigenen real gespielten Partien**.

## 11. Chess960 & Varianten / Fehlerbehandlung
- [x] Alle Varianten (`oddschess`, `chess960`) bleiben vollständig erhalten (`includeVariants` standardmäßig `true`, `502 = 500 chess + 2 oddschess`).
- [x] `UCI_Chess960`-Unterstützung in `NativeStockfishEngine`.
- [x] Robuste Fehlerbehandlung gegen defekte PGNs, Engine-Abstürze und einzelne ungültige Trainingspositionen.

## 12. Dashboard erhalten & Regressionstests
- [x] Dashboard-Layout, Diagramme & Informationsstruktur unverändert beibehalten.
- [x] Echter Vorher/Nachher-Benchmark auf DB-Kopie & realem Stockfish 19:
  - Training öffnen: `21.398,5 ms` → **`6,71 ms`** (**3.189× schneller**)
  - Eröffnungsdetail (140 Partien): `5.325,3 ms` → **`23,22 ms`** (**229× schneller**)
  - Eröffnungsstatistiken (warm): `14,8 ms` → **`0,03 ms`** (**493× schneller**)
  - Stockfish-CPU (8 Kerne): `4 Threads / 1024 MB / bis 100 %` → **`1 Thread / 128 MB / 8,8 % Gesamt-PC-CPU`** (Limit `10 %`)
- [x] TypeScript (`tsc --noEmit` + `tsc -p tsconfig.electron.json --noEmit`): 0 Fehler.
- [x] ESLint (`npm.cmd run lint`): 0 Fehler, 0 Warnungen.
- [x] Unit- & SQLite-Tests (`npm.cmd test`): `5/5` Dateien, **`21/21` Tests bestanden**.
- [x] Produktionsbuild (`npm.cmd run build`) verifiziert (Exit 0, Code-Splitting aktiv).
- [ ] Änderungen sauber committen und auf `Maxknuff/SIGMAANALYSE` (`main`) pushen.

## 13. GitHub-Upload
- [ ] Push auf `Maxknuff/SIGMAANALYSE` (`main`) durchführen.
