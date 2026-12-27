# CHANGELOG — SIGMA-ANALYSE

Alle wesentlichen Änderungen an **SIGMA-ANALYSE** (`Maxknuff/SIGMAANALYSE`) werden hier versioniert dokumentiert.

## [2.1.0] — 2026-12-27

### Neu
- **Zentrale lokale Datenbank `sigma-analysis.db`** im dauerhaften Windows-AppData-Verzeichnis (`%APPDATA%\SIGMA-ANALYSE\sigma-analysis.db`) mit automatischer, verlustfreier Übernahme bestehender `sigma-analyse.sqlite`-Daten (inkl. Backup der Altdatei) und `schema_version`-Verwaltung.
- **Rollierendes 50/450-Analysesystem**:
  - Die **50 zeitlich neuesten** geeigneten Partien werden vollständig Zug-für-Zug mit Stockfish detailliert ausgewertet (`analyses`).
  - Ältere Partien (bis zu 450) erhalten eine **kompakte Schnellbewertung** (`compact_analyses`) aus echten Stockfish-Stichproben (Eröffnung, Mittelspiel, Endspiel) mit prozentualer Spielqualität, Fehler- und Blunder-Quoten.
  - Rutscht eine Partie aus den Top 50, werden ihre Zusammenfassungs-Prozentwerte atomar übertragen, bevor die große Zugliste entfernt wird. Keine Partie oder Statistik geht verloren.
  - Ältere Partien lassen sich auf Wunsch manuell als Ausnahme (`pinned_detailed`) dauerhaft detailliert analysieren.
- **4-stufige Priorisierung** in der Hintergrundwarteschlange:
  1. Allerneueste Partie
  2. Übrige 4 neuesten Partien (Top 5)
  3. Restliche Partien der letzten 50 (Detailanalyse)
  4. Ältere Partien (kompakte Schnellbewertung)
- **Idempotenz über SHA-256 `pgn_hash`**: Bereits gültige Analysen derselben Partie, PGN-Version, Profilstufe und Stockfish-Version werden nicht unnötig neu berechnet.
- **Ehrliche Engine-Informationen & Diagnose** in den Einstellungen:
  - Liest `id name`, `id author` und aktive Parameter direkt über das UCI-Protokoll der gestarteten Engine aus.
  - Trennt klar zwischen *eingestellt*, *technisch angewendet* und *tatsächlich gemessen* (inkl. ehrlichem Hinweis zur Duty-Cycle-CPU-Begrenzung).
  - Exportierbarer technischer **Diagnosebericht (JSON)** ohne Zugangsdaten.
- **Bereich „Über Sigma-Analyse“**: Zeigt echte Build-Metadaten (`appVersion`, `buildDate`, `gitCommit`, `dbSchemaVersion`, `dbPath`, `stockfishVersion`).
- **Brilliant-Highlight-Karte** in der Partieansicht (ausgeschriebenes **Brilliant**, Zugnummer, Bewertung, nachvollziehbare Begründung, Klick-Sprung aufs Brett) sowie ehrlicher Hinweis **„Keine detaillierte Brilliant-Prüfung durchgeführt.“** bei kompakten Auswertungen.
- **Automatisierte GitHub-Releases** mit Windows-Installer (`SIGMA-ANALYSE Setup 2.1.0.exe`) und portabler EXE (`SIGMA-ANALYSE-Portable-2.1.0.exe`).

### Verbessert & Behoben
- **Brilliant-Erkennung**: Schleifen-Optimierung in `detectMaterialSacrifice()` (kein mehrfaches `new Chess()`), präzisere deutsche Begründungen und erweiterte Unit-Tests (Weiß & Schwarz, positive Opfer & negative Kontrollen).
- **Performance**: Kompakte Auswertung älterer Partien benötigt nur einen Bruchteil der Zeit einer Vollanalyse — bei unverändert niedriger CPU-Begrenzung (Standard: `1 Thread`, `128 MB Hash`, `≤ 10 % CPU`, `PRIORITY_LOW`).
- **Sichtbarkeit & Bestand**: `DashboardPage.tsx` Layout unverändert erhalten; Chess960/`oddschess`-Varianten und alle 2.340+ Trainingspositionen bleiben vollständig erhalten.

---

## [2.0.0] — 2026-12-27
- Vollständiger Umbau auf Local-First Windows-Desktop-Anwendung (Electron 40, React 19, Vite, `node:sqlite`, nativer Stockfish 19 Auto-Installer, System-Tray).
- 3-Phasen-Hintergrundwarteschlange, CPU-Begrenzung auf standardmäßig ~10 % (1 Thread), paginiertes Training (`6,71 ms` statt `21,4 s`), gecachte Eröffnungsdetails (`23,22 ms` statt `5,3 s`) mit interaktivem Beispielbrett.
