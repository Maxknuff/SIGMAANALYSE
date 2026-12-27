# PROJECT_PLAN.md — SIGMA-ANALYSE v2.1.0: Zentrale DB, Rollierendes 50/450-System, Brilliant-Erkennung, Engine-Diagnose & Automatische Releases

> Stand: 2026-12-27 | Repository: `Maxknuff/SIGMAANALYSE` (nicht `SIGMACHESS`) | Zielversion: **`2.1.0`** (`v2.1.0`)

---

## Bestandsaufnahme (Ausgangszustand bei v2.0.0)
- **Laufende App entdeckt:** `SIGMA-ANALYSE-Portable-2.0.0.exe` (alter Commit `a1413cd`) lief noch aktiv mit `4 Threads / 1024 MB Hash / Tiefe 14 / MultiPV 3` und verbrauchte über 5.755 s CPU-Zeit, weil bei `d9713bd` noch kein neues GitHub-Release mit Windows-EXE veröffentlicht war.
- **Bisherige DB:** `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` (`502` Partien: `500` `chess`, `2` `oddschess`, `2.340` Trainingspositionen, bisherige Detailanalysen auf allen Partien ohne Größenbegrenzung).
- **Vorhandene gute Basis:** Electron 40, React 19, Vite, `node:sqlite`, nativer Stockfish 19 (`stockfish-windows-x86-64-universal.exe`), 8-stufige Klassifizierung inkl. `Brilliant`, Duty-Cycle-CPU-Drosselung, paginiertes Training (`6,71 ms`), gecachte Eröffnungen (`23,22 ms`), unverändertes Dashboard.
- **GitHub-Tools:** `gh` CLI ist installiert und als `Maxknuff` authentifiziert (`repo`, `workflow`). Aktuell 0 Releases / 0 Tags.

---

## Checkliste (v2.1.0)

### 1. Lokale Datenspeicherung (`sigma-analysis.db`)
- [x] Zentrale Datei `%APPDATA%\SIGMA-ANALYSE\sigma-analysis.db` (dauerhaftes AppData-Verzeichnis, kein Temp/Build-Ordner).
- [x] Automatische, verlustfreie Übernahme aus `sigma-analyse.sqlite` (Legacy-Sicherungskopie bleibt unangetastet!).
- [x] Backup & Wiederherstellung (`.db` / `.sqlite`) in den Einstellungen + Speicherort-Anzeige.
- [x] Transaktionen (`BEGIN IMMEDIATE`), WAL-Modus, `schema_version`-Tabelle.

### 2. Datenbankstruktur
- [x] Neue Tabelle `compact_analyses` für kompakte Prozentwerte älterer Partien.
- [x] Neue Spalten auf `games`: `pgn_hash` (SHA-256) und `pinned_detailed` (manuelle Ausnahme).
- [x] Neue Spalten auf `analyses`: `pgn_hash` für zuverlässige Idempotenz-Prüfung.
- [x] Hilfsfunktion `getStorageBreakdown()` (Exakte Zählung: Detail / Kompakt / Gepinnt / Offen / DB-Größe).

### 3. Verwaltung der letzten 500 Partien & 4. Detaillierte Analyse der letzten 50
- [x] Rollierendes 50-Partien-System: Die **50 zeitlich neuesten** geeigneten Partien behalten volle Zug-für-Zug-Detailanalysen in `analyses`.
- [x] Atomare Umstellung (`enforceRollingDetailedWindow`): Rutscht eine Partie aus den Top 50 (und ist nicht gepinnt), wird zuerst ihre reale Zusammenfassung in `compact_analyses` übertragen, danach erst die Detail-Zugliste entfernt.
- [x] Keine Partie und keine Statistik geht jemals verloren.
- [x] Manuelle Detailanalyse älterer Partien als `pinned_detailed = 1` Ausnahme.

### 5. Kompakte Auswertung älterer Partien (bis zu 450)
- [x] Ressourcenschonende Schnellbewertung (`analyzeGameCompactNative`): repräsentative Stichproben über Eröffnung, Mittelspiel & Endspiel (max. ~12 Züge / 24 Positionen, Tiefe 9, 1 Thread, `MultiPV 1`).
- [x] Alle Prozentwerte (Spielqualität, Gute Züge, Okay, Ungenauigkeiten, Fehler, Blunder, ACPL) stammen aus **tatsächlichen Stockfish-Berechnungen**.
- [x] Eindeutige Kennzeichnung als **„Kompakte Schnellbewertung (Schätzung)“** + `brilliantChecked: false`.

### 6. Brilliant-Erkennung
- [x] `detectMaterialSacrifice()` optimiert (kein redundantes `new Chess()` in der Schleife) und nachvollziehbare Begründung mit exakten Daten (Figur, Feld, Angreifer, Bewertungsstabilität).
- [x] **„Brilliant“** ausgeschrieben in Zugliste, Partieanalyse, Zusammenfassung (inkl. Highlight-Karte mit Sprung aufs Brett!), Kritische Momente und Statistiken.
- [x] Auf kompakten (nicht detailliert geprüften) Partien ehrlicher Hinweis: **„Keine detaillierte Brilliant-Prüfung durchgeführt.“**
- [x] Erweiterte Tests: Positive echte Opfer (Weiß & Schwarz) + negative Kontrollen (normaler bester Zug, einfacher Tausch, Blunder-Opfer, trivial +10).

### 7. Analysegeschwindigkeit & Priorisierung
- [x] **Priorität 1:** Allerneueste Partie.
- [x] **Priorität 2:** Übrige 4 neuesten Partien (Top 5 zuerst).
- [x] **Priorität 3:** Restliche Partien innerhalb der letzten **50** (Detailanalyse).
- [x] **Priorität 4:** Ältere Partien bis 500 (**kompakte Schnellbewertung**).
- [x] Idempotenz-Schlüssel aus `gameId` + `pgnHash` + `profile` + `engineVersion` — keine unnötigen Wiederholungen.

### 8. Stockfish-Version & Konfiguration & 9. Ressourcenbegrenzung
- [x] Echte UCI-Daten (`id name`, `id author`, gemeldete Engine-Optionen) direkt aus der gestarteten Engine auslesen.
- [x] Standardwerte unverändert konservativ: `1 Thread`, `128 MB Hash`, `cpuLimitPercent = 10 %`, `PRIORITY_LOW`, Duty-Cycle-Pause.
- [x] Ehrliche Beschreibung der CPU-Begrenzung (kein falsches OS-Hard-Cap-Versprechen).

### 10. Einstellungen und Diagnose
- [x] Neuer Bereich **„Engine-Informationen und Diagnose“** mit klarer Trennung: *Gewünscht* vs. *Technisch angewendet* vs. *Tatsächlich gemessen*.
- [x] Exportierbarer technischer **Diagnosebericht (JSON)** ohne Zugangsdaten.
- [x] Neuer Bereich **„Über Sigma-Analyse“** mit realer `appVersion`, `buildDate`, `gitCommit`, `stockfishVersion`, `dbSchemaVersion` und `dbPath`.

### 11. Versionsverwaltung
- [x] Version erhöht: **`2.0.0` → `2.1.0`**.
- [x] Build-Zeit-Metadaten dynamisch in Electron & Renderer injiziert (keine fest eingetragenen Versionsstrings).
- [x] `CHANGELOG.md` angelegt und gepflegt.

### 12. Windows-Build & 13. GitHub-Release
- [x] Produktionsbuild (`npm.cmd run build`) erfolgreich.
- [ ] Windows-Installer & portable EXE gebaut (`npm.cmd run dist:win`).
- [ ] Gebaute EXE lokal smoke-getestet (Start, DB-Öffnung, Version, sauberer Exit).
- [ ] Git-Commit auf `main` gepusht, Git-Tag `v2.1.0` erstellt & gepusht.
- [ ] GitHub-Release **`v2.1.0`** mit **beiden Windows-EXEs** als Assets und Changelog veröffentlicht & via `gh release view v2.1.0` verifiziert.

### 14. Regressionstests
- [x] `npm.cmd run typecheck` (0 Fehler).
- [x] `npm.cmd run lint` (0 Fehler).
- [x] `npm.cmd test` (`5/5` Dateien, `24/24` Tests bestanden inkl. neuer Tests für `sigma-analysis.db`, rollierendes 50er-System, `pinned_detailed`, kompakte Analyse, Idempotenz, Brilliant).
- [x] Realer Stockfish-19-Test (`Stockfish 19`, `34 ms` bei Tiefe 9 / 1 Thread / `PRIORITY_LOW`, `98,3 MB`).
- [x] `DashboardPage.tsx` Layout/Design unverändert erhalten.
