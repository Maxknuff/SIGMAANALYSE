# CHANGELOG — SIGMA-ANALYSE

Alle wesentlichen Änderungen an **SIGMA-ANALYSE** (`Maxknuff/SIGMAANALYSE`) werden hier versioniert dokumentiert.

## [2.5.2] — 2026-12-28

### Behoben (Synchronisierungs-Zuverlässigkeit & ehrliche Chess.com-API-Diagnose)
- **Keine stillen Abbrüche mehr bei parallelen Syncs (`electron/backgroundWorker.ts`)**:
  - Ein Klick auf **„Profil aktualisieren“** oder **„Neue Partien prüfen“** während einer laufenden Hintergrundprüfung gibt nun kein `null` mehr zurück, sondern wartet auf die laufende Synchronisierung (`activeSyncPromise`) und liefert das echte Ergebnis (bzw. startet einen erzwungenen Folgelauf).
- **Hintergrund-Elo-Prüfung läuft auch bei pausierter Stockfish-Analyse**:
  - Bisher stoppte `onEloPollTick()` die Chess.com-Prüfung komplett, sobald die Analyse-Warteschlange pausiert wurde. Jetzt bleiben Partien- & Rating-Prüfung aktiv (nur das automatische Starten neuer Stockfish-Jobs respektiert `autoRestartBlocked`). Prüfintervall von `90s` auf **`60s`** verkürzt.
- **Erweiterter `/pgn`-Abgleich (`electron/chesscomClient.ts`)**:
  - Gleicht auf `update`/`latest`-Prüfungen immer die neuesten 20 Partien aus `/games/YYYY/MM/pgn` gegen JSON ab — nicht erst, wenn die Gesamtanzahl im PGN-Archiv größer ist.
- **Ehrliche Anzeige des Chess.com-Cloudflare-Cache-Alters (`Age`-Header)**:
  - Live gemessen auf `api.chess.com/pub/...`: Cloudflare liefert teilweise **`cf-cache-status: HIT` mit `age: 1472s` (~24,5 Min.)** — unabhängig von `Cache-Control: no-cache` oder Query-Parametern.
  - Das tatsächliche Cache-Alter wird nun aus dem HTTP-`Age`-Header ausgelesen und im Diagnose-Toast angezeigt (z. B. *„· Chess.com-API-Cache: ~25 Min. alt“*), sodass sofort klar ist, ob Chess.com eine frische Partie noch verzögert ausliefert.
- **„Profil aktualisieren“ zeigt das echte Sync-Ergebnis**:
  - Gibt nun strukturierte `{ profile, sync }`-Ergebnisse zurück und zeigt die genaue Anzahl neuer Partien, den Archivstatus oder das API-Cache-Alter im Toast an statt eines pauschalen Standardtextes.

### Tests
- `tests/v251SyncBugfix.test.ts` erweitert (Cloudflare-`Age`-Header-Ausgabe und `/pgn`-Fund trotz gleicher Partienanzahl wie im veralteten JSON-Archiv).

---

## [2.5.1] — 2026-12-27

### Kritischer Bugfix (Chess.com-Partienerkennung)
- **Live reproduzierte Ursache behoben**: Das JSON-Monatsarchiv der Chess.com-API (`/games/YYYY/MM`) kann hinter dem offiziellen PGN-Archiv (`/games/YYYY/MM/pgn`) zurückhängen (live reproduziert bei `withoutmax`: **191** Partien im JSON vs. **192** im PGN-Archiv inkl. `withoutMax` vs. `tymon301017`). Bei Aktualisierungen des aktuellen Monatsarchivs gleicht `electron/chesscomClient.ts` nun automatisch auch das offizielle `/pgn`-Archiv ab — selbst wenn JSON `HTTP 304` zurückliefert.
- **„Profil aktualisieren“ und „Neue Partien prüfen“ vereinheitlicht**:
  - Bisher aktualisierte „Profil aktualisieren“ (`chesscom:refreshProfile`) Partien nur indirekt bei einer erkannten Elo-Veränderung, während „Neue Partien prüfen“ (`chesscom:import` mit `mode: 'update'`) einen getrennten Codepfad ohne Profilabgleich und mit bedingtem `304`-Caching nutzte.
  - Beide Funktionen verwenden nun exakt denselben zuverlässigen Synchronisierungsdienst (`queueManager.checkNewGamesFromChessCom(..., forceRefresh: true)`): aktualisiert Profil, Ratings **und** neueste Partien (JSON + PGN-Abgleich, ohne veralteten ETag beim manuellen Klick).
- **Partienerkennung unabhängig von Elo-Änderungen**:
  - Neu importierte Partien werden immer sofort mit höchster Priorität (`phase: 1, priority: 3500`) eingereiht — egal ob sich das Rating verändert hat oder nicht. Eine Elo-Veränderung bleibt ein zusätzlicher Auslöser für verzögert veröffentlichte Partien.
- **Endpoint-übergreifender Duplikatschutz (`electron/database.ts`)**:
  - Verhindert doppelte Einträge zwischen Chess.com-JSON (`cc:<numeric-url>`), offiziellem `/pgn`-Archiv (`cc:<uuid-link>`) und manuell eingefügten PGNs (`pgn:<hash>`) über exakte ID/URL sowie Spieler/Zeitkontrolle/Zeitfenster/Zug-Fingerprint.
- **Ehrliche Diagnosemeldungen & Logs**:
  - Ersetzt die missverständliche Meldung *„Gesamthistorie vollständig synchronisiert (2 Archive, 0 neu, 0 vorhanden)“* bei Update-Prüfungen durch präzise Angaben je Archiv (`HTTP 200` / `304` / `+PGN`, geprüft, neu, bereits gespeichert).
- **Teardown-Fix (`electron/backgroundWorker.ts`)**:
  - Guard in `startLoop()` (`catch`-Block) verhindert `Error: database is not open` beim Schließen während laufender Stockfish-Analysen.

### Tests
- Neue Pflicht-Testsuite `tests/v251SyncBugfix.test.ts` (alle 12 Szenarien inkl. verzögertem JSON-Archiv + PGN-Fallback, Elo-unabhängiger Erkennung, Endpoint-übergreifender Deduplizierung, `forceRefresh` ohne `If-None-Match` und beider Zeitkontrollen/Farben).

---

## [2.5.0] — 2026-12-27

### Neu (Automatische Partieerkennung über Elo-Veränderungen)
- **Automatische Elo-Überwachung pro Zeitkontrolle (`electron/eloWatcher.ts`)**:
  - Nutzt direkt den bestehenden Chess.com-Stats-Endpunkt (`/pub/player/{username}/stats` via `fetchStats` / `syncProfile`) — keine parallele Architektur, keine Änderungen an Dashboard, Statistiken, Training oder Eröffnungen.
  - Vergleicht **Rapid**, **Blitz** und **Bullet** getrennt (Rating-Änderung, `wins+losses+draws`-Zuwachs inkl. Remis mit 0 Elo-Delta sowie `lastDate`).
  - Leichtgewichtige Prüfung alle `90 Sekunden` während des Hintergrundbetriebs (`eloPollTimer`) sowie automatisch bei jedem Programmstart, Routine-Sync und manueller Profilaktualisierung (`chesscom:refreshProfile`).
- **Dauerhafter Synchronisierungsstatus & verzögerte Chess.com-Archive**:
  - Ein erkannter Rating-Wechsel wird sofort in SQLite (`kv_settings` → `elo_sync_state`) persistiert, sodass weder verzögerte Archiv-Veröffentlichungen (HTTP `304`) noch ein Schließen/Neustart der Anwendung die Erkennung verlieren.
  - Kontrollierte Wiederholungen mit Backoff (`30s → 60s → 90s → 120s → 180s`, max. `20` Schnellversuche).
  - Keine künstlichen Partien und keine Analysen ohne echte PGN-Daten.
- **Sofortige Prioritätsanalyse & Duplikatschutz**:
  - Neu identifizierte Partien werden chronologisch **neueste zuerst** mit höchster automatischer Priorität (`phase: 1, priority: 3500`) in die bestehende Stockfish-Warteschlange eingereiht (alle bisherigen Ressourcenprofile & CPU-Grenzen bleiben unverändert).
  - Strenger Schutz vor doppelten Analysen über `gameId`, `pgnHash`, `isAnalysisCurrent` und Queue-Status.
- **Dezente Status- & Benachrichtigungsmeldungen** (über bestehende Glocke & Warteschlangenstatus):
  - *„Neue Partie erkannt – Import wird gestartet.“*
  - *„Neue Partie importiert – Stockfish-Analyse gestartet.“*
  - *„Partieanalyse abgeschlossen.“*

### Tests
- Neue Testsuite `tests/v250EloWatcher.test.ts` für alle 9 Pflichtszenarien (Rapid/Blitz/Bullet getrennt, Remis mit 0 Delta, mehrere Partien neueste zuerst, verzögertes Archiv/Retry, Duplikatschutz, bereits analysierte Partien, Abbruch/Schließen & Fortsetzen nach Neustart).

---

## [2.4.0] — 2026-12-27

### Behoben (Vollständiges Schließen & Zeitraumfilter)
- **Vollständiges Beenden beim Klick auf `X`**:
  - Bisher versteckte das Schließen-Event das Fenster lediglich in den System-Tray (`minimizeToTray: true`).
  - Neuer Standard ist **`minimizeToTray: false`** (inkl. einmaliger Migration `close_behavior_v240` für bestehende Installationen; optional weiterhin explizit in den Einstellungen reaktivierbar).
  - Neuer idempotenter `performCleanShutdown()`-Ablauf: bricht Import/Sync ab, stoppt Timer und Warteschlange, sendet `quit` + zerstört Stdio-Pipes + terminiert Stockfish-Prozessbaum auf Windows (`taskkill /T /F`), führt `PRAGMA wal_checkpoint(TRUNCATE)` aus, schließt SQLite sauber, zerstört Tray und beendet den Windows-Prozess vollständig (inkl. `600 ms` Sicherheitsnetz).
  - Tray-Menüeintrag eindeutig umbenannt in **„Programm vollständig beenden“**.
- **Doppelten Zeitraumfilter „Heute“ entfernt**:
  - Einziger kurzfristiger Zeitraumfilter ist nun der gleitende Filter **„Letzte 24 Stunden“** (`now - 24h`) neben `48h`, `7 Tage`, `1 Monat`, `6 Monate`, `1 Jahr` und `Alle Partien`.

### Verbessert (Rating-Diagramme, CP/ACPL & Eröffnungen)
- **Echte Zeitachse & Uhrzeiten in Rating-Diagrammen**:
  - Mehrere Partien am selben Tag werden nicht mehr zusammengefasst oder gleichmäßig gestreckt, sondern über `timestampMs` (`scale="time"`) in ihren echten zeitlichen Abständen dargestellt.
  - Achsenbeschriftung und Tooltip zeigen Datum, genaue **Uhrzeit** (lokale Zeitzone), Rating vor der Partie, Rating nach der Partie, Rating-Veränderung (`Δ`), Gegner und Ergebnis.
- **Fachlich korrekte & verständliche CP-/ACPL-Anzeige**:
  - ACPL (Average Centipawn Loss) wird ausschließlich aus eigenen analysierten Zügen berechnet und konsequent in **`CP`** (nicht `%`) mit Bauernwert-Einordnung (`≈ X,XX Bauernwerte Verlust/Zug`) und Tooltip-Erklärung angezeigt — klar getrennt von der **Genauigkeit (`%`)**.
  - Neue KPI-Karte **„Ø Verlust (ACPL)“** auf der Statistikseite; einheitliche Anzeige auch im Dashboard und in der Einzelpartieansicht.
- **Kompakter Eröffnungsbereich**:
  - Startet nun mit den **Top 8 tatsächlich gespielten Eröffnungen** (Tabs: `Häufigste`, `Weiß`, `Schwarz`, `Kürzlich`, `Favoriten` mit dauerhaft gespeicherten ★-Favoriten).
  - Optionales Aufklappen auf alle eigenen Eröffnungen (`Alle meine Eröffnungen anzeigen`) und eingeklapptes Theorie-Nachschlagewerk. Alle deutschen Erklärungen und das interaktive Beispielbrett bleiben vollständig erhalten.

### Dokumentation
- **Professionelles GitHub-`README.md`** mit Badges, Inhaltsverzeichnis, Feature-Übersicht, Installations-/Update-Anleitung, Systemvoraussetzungen, Datenschutz-Pfaden, Fehlerbehebung, Lizenzen und Screenshot-Ordner (`docs/screenshots/README.md`).

### Tests
- `tests/v220Features.test.ts` auf gleitenden `24h`-Filter aktualisiert.
- Neue Testsuite `tests/v240Polish.test.ts` (Standard-Shutdown & Legacy-Migration, mehrfache Partien am selben Tag mit echten Zeitstempeln & Deltas, gewichtete `avgAcpl` in CP getrennt von Genauigkeit `%`, persistierte Eröffnungsfavoriten).

---

## [2.3.0] — 2026-12-27

### Behoben (Stabilität & Absturzsicherheit)
- **Ursache für Hängenbleiben bei ~502–530 Partien & Abstürze behoben**:
  - Die bisherige Fehlerbehandlung brach bei einem einzelnen fehlgeschlagenen Monatsarchiv (z. B. HTTP `500`/`502`/`429`) den gesamten Import ab; gleichzeitig fehlten persistente Archivstatus- & Block-Checkpoints.
  - Neue SQLite-Tabellen (`schema_version = 5`, automatisches `.pre-v5.bak`-Backup): `import_archives`, `import_errors`, `import_state` und `feedback_reports`.
  - Nach jedem **9er-Block** (`IMPORT_BATCH_SIZE = 9`): SQLite-Transaktion + persistenter Checkpoint + Event-Loop-Yield (`setImmediate`), sodass die UI flüssig bleibt und der Arbeitsspeicher auch bei 1.000–5.000+ Partien flach bleibt.
  - **Wiederaufnahme (`mode: 'resume'`)**: Abgebrochene oder abgestürzte Importe starten exakt ab dem letzten gespeicherten Checkpoint ohne Duplikate.
  - **Fehlerhafte Einzelpartien** werden isoliert in `import_errors` gespeichert (inkl. Retry-Button), ohne den Gesamtimport abzubrechen.
  - **Ehrlicher Abschlussstatus**: unterscheidet klar zwischen *„Gesamthistorie vollständig synchronisiert“* und *„Synchronisierung unvollständig – X Archive konnten nicht geladen werden“* (HTTP `502` wird nicht mehr mit 502 Partien verwechselt).
- **Warteschlange & Abbrechen repariert**:
  - Klare Trennung zwischen **Pausieren**, **Fortsetzen**, **Aktuelle abbrechen**, **Alle Analysen abbrechen** und **Alle Hintergrundaufgaben abbrechen** (mit Bestätigung).
  - Setzt `autoRestartBlocked = true`, stoppt Import/Sync/Stockfish sofort und bewahrt alle gespeicherten Partien und abgeschlossenen Analysen.
- **Kontrolliertes Limit-Eingabefeld** in den Einstellungen: Standard ist *„Alle verfügbaren Partien“*, optionales begrenztes Limit als sauber kontrolliertes Text-Zahlenfeld (`1000`, `2000` usw., kein sofortiges Zurücksetzen auf `0` beim Tippen).

### Neu
- **Feedback & Diagnose (`/feedback`)**:
  - Lokale Fehler- & Verbesserungsvorschläge mit 9 Kategorien, automatischer Sammlung technischer Diagnosedaten (Version, OS, RAM, DB-Status, Archivstatus, letzter Fehler/Stacktrace, Engine-Daten, Logs).
  - **Datenschutz standardmäßig aktiv**: Benutzername geschwärzt (`PLAYER_REDACTED`), keine Passwörter/Tokens/PGNs, Vorschau + ausdrückliche Bestätigung vor jedem Export.
  - Export als **ZIP** (reiner Zero-Dependency-ZIP-Writer inkl. JSON, Markdown & Logtail), **JSON**, **Markdown** oder Zwischenablage.
  - Lokaler **Feedbackverlauf** + Import strukturierter JSON-Ergebnisberichte.
- **Globaler Crash- & Laufzeitlogger** (`%APPDATA%\SIGMA-ANALYSE\logs\sigma-analyse.log`) für `uncaughtException`, `unhandledRejection` und `render-process-gone`.

### Tests
- Neue verpflichtende Stabilitäts-Testsuite (`tests/v230Stability.test.ts`): 1.050 Partien über 12 Archive, Abbruch & Fortsetzung in der Zone 500–530 ohne Duplikate, HTTP `429`/`500`/`502`/JSON-/Netzwerkfehler, fehlerhafte Einzel-PGNs, `cancelAllAnalyses` / `cancelAllQueueJobs`, ZIP-Header/CRC32, Feedback-CRUD und Zeitraumfilter.

---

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
