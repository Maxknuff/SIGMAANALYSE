# PROJECT_PLAN.md — SIGMA-ANALYSE v2.2.0: Vollimport (~1.000+ Partien), Top-10-Analyse, Rating-Zeiträume, Sidebar, Glocke & Sharing

> Stand: 2026-12-27 | Repository: `Maxknuff/SIGMAANALYSE` (nicht `SIGMACHESS`) | Zielversion: **`2.2.0`** (`v2.2.0`)

---

## Bestandsaufnahme (Ausgangszustand bei v2.1.0)
- **Datenquelle `withoutmax`:** Offizielle Chess.com-Stats zeigen **`802` gewertete Partien** (`271` Rapid, `445` Blitz, `74` Bullet, `12` Daily) über **12 Monatsarchive** (`2026/01`–`2026/12`) — zzgl. ungewerteter Partien/Varianten (~900–1.000 Partien).
- **Aktuelle Importbegrenzung:** `backfillLimit: 500` in `chesscomClient.ts`, `database.ts`, `DesktopOnboarding.tsx` schneidet ältere Partien ab.
- **Aktuelle Analyselogik:** Rollierendes 50/450-System mit automatischer Kompakt-Auswertung. Laut Nutzeranforderung wird das nun vereinfacht und fokussiert auf: **nur die neuesten 10 Partien automatisch detailliert analysieren**, ältere Partien bleiben erhalten (manuelle Detailanalyse weiter möglich).
- **Navigation:** Bisher fixe Sidebar ohne Einklapp-Funktion, ohne Gegner-Schnellsuche, ohne Statistik-Seite, ohne Profil-Menü.
- **Fehlend:** Zeitraumfilter (`Heute`, `24h`, `48h`, `7d`, `1M`, `6M`, `1J`, `Alle`), Elo-Zuwachs/Analyseabdeckung pro Zeitraum, Benachrichtigungsglocke inkl. deduplizierter Brilliant-Meldungen, „Analyse teilen“-Dialog (interaktives HTML, annotiertes PGN, PDF).

---

## Checkliste (20 Bereiche)

### 1. Vollständiger Chess.com-Import & 2. 500-Partien-Limit entfernen
- [x] Keine künstliche Begrenzung auf 500 Partien mehr (Standard: **alle** verfügbaren Monatsarchive; bei `withoutmax` live **`877`** Partien über 12 Monate statt bisher 502!).
- [x] Schrittweises Speichern in **9er-Blöcken** (`IMPORT_BATCH_SIZE = 9`) mit laufender Fortschrittsanzeige (Gesamt, Importiert, Offen, Block, letzter Sync).
- [x] Einzelne defekte Partien brechen den Gesamtimport niemals ab.
- [x] Unterbrochener Import wird beim nächsten Lauf fortgesetzt (ohne Duplikate).

### 3. Inkrementelle Aktualisierung
- [x] Beim Programmstart automatisch neueste Partien prüfen (Top 10 aktuell halten).
- [x] Wenn seit dem letzten Vollabgleich **≥ 9 neue Partien** hinzugekommen sind, automatische zusätzliche Archiv-Synchronisierung anstoßen.
- [x] ETag / 304 / 429 Backoff beachten; verständlicher Hinweis bei Chess.com-API-Caching.

### 4. Analyse der neuesten 10 Partien & 5. Analyseprioritäten
- [x] **P1:** Neueste Partie (Detailanalyse, Tiefe 14, `MultiPV 2`, volle Brilliant-Prüfung).
- [x] **P2:** Restliche 9 neuesten Partien (Top 10 gesamt).
- [x] **Ältere Partien (> 10):** Keine automatische Stockfish-Analyse mehr; bleiben für Statistiken/Rating/Suche erhalten.
- [x] Manuelle „Vollständig analysieren“-Option für jede ältere Partie.
- [x] Bereits gespeicherte Analysen werden beim Herausrutschen aus den Top 10 **niemals gelöscht**.
- [x] Konservative CPU-Begrenzung (`1 Thread`, `128 MB`, `≤ 10 % CPU`, `PRIORITY_LOW`) bleibt erhalten.

### 6. Vollständige Rating-Historie & 7. Zeitraumfilter
- [x] Getrennte Rating-Historien für **Rapid**, **Blitz**, **Bullet** aus allen importierten Partien.
- [x] Zeitraumfilter: **Heute**, **Letzte 24 Stunden**, **Letzte 48 Stunden**, **Letzte 7 Tage**, **Letzter Monat**, **Letzte 6 Monate**, **Letztes Jahr**, **Alle Partien**.
- [x] Saubere Trennung von „Heute“ (lokale Mitternacht) vs. „Letzte 24 Stunden“ (`now - 24h`).

### 8. Genauigkeit, 9. Gewinnquoten & 10. Elo-Zuwachs
- [x] Start-Rating, End-Rating, **Elo-Zuwachs** (`Ende - Start`), Bestes Rating im Zeitraum.
- [x] Siege, Remis, Niederlagen, Gewinnquote, Weiß vs. Schwarz pro Zeitraum.
- [x] **Genauigkeit** ausschließlich aus tatsächlich analysierten Partien im Zeitraum inkl. transparenter Abdeckung (`„84,2 % – basierend auf 8 von 12 analysierten Partien“`).
- [x] Eigene `/statistics`-Seite plus verbesserte Rating-Karte im Dashboard (ohne Designbruch).

### 11. Neue Sidebar & 12. Gegnerbezogene Suche & 16. Benutzerprofil
- [x] Einklappbare linke Sidebar: Dashboard, Meine Partien, Analysen, Eröffnungen, Training, **Statistiken**, Einstellungen.
- [x] Zentrale Live-Suche (SQLite `db:searchGames`): Gegnername (z. B. `Tenere`), Datum, Ergebnis, Eröffnung, Zeitkontrolle.
- [x] Benutzerprofil unten mit Klick-Menü (Username, Ratings, Daten aktualisieren, Einstellungen, Profil entfernen).

### 13. Brilliant-Erkennung & 14. Glocke & Benachrichtigungen
- [x] Persistente SQLite-Tabelle `notifications` mit eindeutiger ID (keine doppelten Meldungen!).
- [x] Glocke in oberer Leiste mit Ungelesen-Zähler, Gelesen/Alle gelesen/Entfernen.
- [x] **Brilliant entdeckt!** nur aus echten Detailanalysen; Klick öffnet `/games/:id?ply=N` direkt beim entsprechenden Zug!
- [x] Optionale native Windows-Benachrichtigungen (aktivierbar in Einstellungen).

### 15. Teilen einzelner Partieanalysen
- [x] Button **„Analyse teilen“** in `GameDetailPage`.
- [x] Auswählbare Bausteine (Infos, Züge, Schachbrett, Bewertungen, Brilliant, Kritische Momente, Graph, Zusammenfassung).
- [x] **Eigenständige interaktive HTML-Datei** (offline nutzbar mit SVG-Brett, Navigation & Graph), **annotiertes PGN** (`[%eval]`, `[%clk]`), **PDF-Export** (`printToPDF`).
- [x] Strikter Datenschutz: nur die eine gewählte Partie, keine anderen Partien/Einstellungen.

### 17. Performance & 18. Lokale Datenbank
- [x] Sofortige Ladeindikatoren bei längeren Aktionen.
- [x] SQLite-Indizes für `searchGames`, `notifications` und `games`; keine künstliche 500er-Grenze.
- [x] Automatisches Schema-Upgrade (`schema_version = 4`) ohne Datenverlust (inkl. automatischem Backup vor Migration!).

### 19. Versionierung & 20. Windows-EXE und GitHub-Release
- [x] Version erhöht: **`2.1.0` → `2.2.0`**.
- [x] `CHANGELOG.md` aktualisiert.
- [x] TypeScript, ESLint, Tests (`6/6` Dateien, `27/27` Tests) & Produktionsbuild bestanden.
- [x] Windows-Installer & portable EXE gebaut und smoke-getestet (`Setup 2.2.0.exe` `105,78 MB`, `Portable-2.2.0.exe` `95,78 MB`).
- [x] Commit gepusht (`6e6101c`), Git-Tag `v2.2.0`, GitHub-Release **`v2.2.0`** inkl. beider EXEs veröffentlicht & verifiziert.
