# CHANGELOG — SIGMA-ANALYSE

Alle wesentlichen Änderungen an **SIGMA-ANALYSE** (`Maxknuff/SIGMAANALYSE`) werden hier versioniert dokumentiert.

## [2.2.0] — 2026-12-27

### Neu
- **Vollständiger Chess.com-Import ohne 500-Partien-Limit**: Alle verfügbaren Monatsarchive werden in **9er-Blöcken** schrittweise importiert und sofort in SQLite gesichert. Ein unterbrochener Import wird fortgesetzt; defekte Einzelpartien brechen den Import nicht mehr ab.
- **Inkrementelle Aktualisierung**: Automatischer Abgleich der neuesten 10 Partien beim Programmstart; sobald ≥ 9 neue Partien seit dem letzten Vollabgleich vorliegen, wird automatisch eine zusätzliche Archiv-Synchronisierung ausgelöst.
- **Neue Top-10-Analyselogik**: Nur die **10 neuesten** geeigneten Partien werden automatisch detailliert mit Stockfish analysiert (P1: allerneueste Partie, P2: übrige 9). Ältere Partien bleiben vollständig für Rating-Verlauf, Statistiken, Eröffnungen und Suche gespeichert; manuelle Detailanalysen älterer Partien sind jederzeit möglich. Vorhandene Analysen werden nicht mehr automatisch gelöscht.
- **Vollständige Rating-Historie & 8 Zeitraumfilter**: Getrennt für Rapid, Blitz und Bullet mit **Heute**, **Letzte 24 Stunden**, **Letzte 48 Stunden**, **Letzte 7 Tage**, **Letzter Monat**, **Letzte 6 Monate**, **Letztes Jahr** und **Alle Partien** — inkl. Start-/End-Rating, **Elo-Zuwachs**, Gewinnquote, Weiß/Schwarz-Bilanz und transparenter **Analyseabdeckung**.
- **Neue Seite „Statistiken“ (`/statistics`)** für detaillierte Zeitraum- und Zeitkontroll-Auswertungen.
- **Einklappbare linke Sidebar** (inkl. mobiler Ansicht) mit **sofortiger SQLite-Gegnersuche** (z. B. `Tenere`, Datum, Ergebnis, Eröffnung, Zeitkontrolle) und **Benutzerprofil-Menü** am unteren Ende.
- **Benachrichtigungsglocke & Brilliant-Meldungen**: Persistente, deduplizierte `notifications`-Tabelle in SQLite. Klick auf eine **Brilliant**-Meldung öffnet direkt die entsprechende Partie und springt auf den exakten Zug (`?ply=N`). Optional native Windows-Benachrichtigungen.
- **„Analyse teilen“**: Export einzelner Partien als **eigenständige interaktive HTML-Datei** (offline nutzbar mit SVG-Schachbrett, Zugnavigation, Bewertungsgraph & Brilliant-Anzeige), als **annotiertes PGN** (`[%eval]`, `[%clk]`, Kommentare) oder als **PDF-Bericht**. Strikter Datenschutz: es werden ausschließlich Daten der gewählten Partie exportiert.

### Verbessert & Behoben
- **Datenbank-Schema v4**: Neue `notifications`-Tabelle, automatisches Vorab-Backup bei Schema-Upgrade, Suchindex auf `games(owner_username, opponent_name)` — null Datenverlust.
- **Performance**: `useDesktop` & Sidebar-Suche arbeiten mit begrenzten SQLite-Abfragen; CPU-Begrenzung (`1 Thread`, `128 MB`, `≤ 10 % CPU`, `PRIORITY_LOW`) bleibt vollständig erhalten.
- **DesktopOnboarding**: Standardmäßig auf vollständigen Import aller verfügbaren Partien umgestellt.

---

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
