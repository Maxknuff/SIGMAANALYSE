# PROJECT_PLAN.md — SIGMAANALYSE (SIGMACHESS Analysis & Training Platform)

> Stand: 2026-12-27 | Repository: `https://github.com/Maxknuff/SIGMAANALYSE` | Ziel: Dauerhaft kostenlose, moderne, browserbasierte Schach-Analyse- und Trainingsplattform mit Chess.com-Import und lokaler Stockfish-19-WASM-Engine.

---

## 1. Analyse des bestehenden Repositories

- [x] Lokales Arbeitsverzeichnis `f:\Github\SIGMAANALYSE` und GitHub-Remote geprüft (`Maxknuff/SIGMAANALYSE`).
- [x] Bestehendes Repository geklont/verknüpft (`main`, initialer Stand: nur `README.md` und `LICENSE`).
- [x] Hinweis zum Repo-Namen geprüft: `Maxknuff/SIGMACHESS` ist ein separates, bereits bestehendes lokales OBS-Broadcast-Projekt und bleibt vollständig unberührt.
- [x] Entwicklungsumgebung geprüft: Node.js `v24.12.0`, npm `11.6.2` (über `npm.cmd`), GitHub CLI `gh 2.89.0` (authentifiziert als `Maxknuff`), Vercel CLI noch nicht global installiert.
- [x] Bestehende `README.md` durch vollständige Projektdokumentation (inkl. Lizenzhinweise, Architektur, Deployment, Datenschutz/lokale Datenspeicherung) ersetzt.

---

## 2. Technische Architektur

Ziel: 100 % kostenloses Hosting (Vercel Hobby), keine laufenden Server-/DB-/API-Kosten, gesamte Engine-Rechenleistung im Browser des Benutzers.

- [x] Next.js 16 (App Router) + React 19 + TypeScript (Strict Mode) + Tailwind CSS v4 + ESLint + Vitest eingerichtet.
- [x] Design-Tokens und Glas-Komponenten (Desktop-Sidebar, mobile Bottom-Nav, Glass-Panels, Toasts, Skeletons) erstellt.
- [x] Datenmodelle und Typdefinitionen (`src/types/chess.ts`) definiert.
- [x] IndexedDB-Schema und CRUD-Layer (`src/lib/storage/db.ts`) mit Dexie implementiert.
- [x] LocalStorage-Einstellungs-Store (`src/lib/storage/settings.ts`) implementiert.
- [x] Globale Error Boundary (`src/components/ui/ErrorBoundary.tsx`) & verständliche Fehlerzustände eingerichtet.

---

## 3. Chess.com-API-Integration

- [x] Serverseitige API-Route `/api/chesscom/player/[username]` (Profil, Validierung, 400/404/429/5xx).
- [x] Serverseitige API-Route `/api/chesscom/player/[username]/stats`.
- [x] Serverseitige API-Route `/api/chesscom/player/[username]/archives`.
- [x] Serverseitige API-Route `/api/chesscom/player/[username]/games/[year]/[month]` (JSON + `?format=pgn`, ETag/`If-None-Match` → `304 Not Modified`, Cache-Control).
- [x] Chess.com-Benutzernamen-Validierung (Regex + Normalisierung, keine Passwörter).
- [x] Rate-Limit-Behandlung (`429 Retry-After`), exponentielles Backoff & Zeitüberschreitungen.
- [x] Erststart-Einrichtung (`OnboardingCard`): Benutzername prüfen → Profil & Ratings laden → letzte Partien importieren → Dashboard öffnen.
- [x] Profil jederzeit änderbar oder entfernbar; klarer Hinweis auf lokale Speicherung.

---

## 4. Integration der Stockfish-Engine

- [x] Aktuelle stabile Stockfish-Version geprüft: **Stockfish 19** (`stockfish@19.0.2`, GPL-3.0).
- [x] Zwei echte Leistungsstufen konfiguriert:
  - **Schnelle Analyse**: `stockfish-19-lite-single.wasm` (1,76 MB, direkt unter `public/stockfish/` gehostet, sofort startklar).
  - **Starke Analyse**: `stockfish-19-single.js` (lokal) + `stockfish-19-single.wasm` (94,57 MB, Lazy-Loading über `unpkg.com` mit CORS `Access-Control-Allow-Origin: *`, Download-Fortschritt und Cache-API-Persistenz) — hält den Vercel-Hobby-Bundle klein (< 3 MB)!
- [x] Kein Multithreading-/COOP/COEP-Zwang (volle Kompatibilität mit Chess.com-Avataren, Safari & Mobilgeräten).
- [x] Dedizierter Web Worker + `StockfishClient` (`src/lib/engine/stockfishClient.ts`) mit UCI-Protokoll.
- [x] Robuster UCI-`info`-Parser (`src/lib/engine/uciParser.ts`) für `score cp`, `score mate`, `depth`, `nodes`, `nps`, `multipv`, `pv` und `bestmove`.
- [x] Download-Fortschrittsanzeige und Cache-API-Zwischenspeicherung für Engine-Dateien.
- [x] Analyse pausierbar, fortsetzbar und sofort abbrechbar; Worker wird bei Nichtgebrauch terminiert.
- [x] GPL-3.0-Lizenzhinweis und Quellcode-Verweis (`public/stockfish/STOCKFISH_LICENSE.txt`, `THIRD_PARTY_NOTICES.md`, `/settings`).

---

## 5. Import und Speicherung der eigenen Partien

- [x] Sequenzieller Import von Monatsarchiven (`src/lib/chesscom/client.ts`).
- [x] Import-Modi: Letzte Partien, bestimmter Zeitraum, gesamte Spielhistorie, inkrementelles Update (`ETag`/`304`), manueller PGN-Import (Einzel- & Multi-PGN).
- [x] Eindeutige Partie-ID (Chess.com-URL bzw. deterministischer Hash) verhindert Duplikate.
- [x] Korrekte Erkennung von Spielerfarbe, Gegnername, Ratings, Ergebnis (aus Benutzersicht), Zeitkontrolle, Datum, Zuganzahl, ECO & Eröffnung.
- [x] Varianten-Erkennung (z. B. Chess960) inkl. klarer Kennzeichnung.
- [x] Fortschrittsanzeige (Gefunden, Importiert, Übersprungen, Verbleibend, Abbrechen).
- [x] Einzelne Partien löschen, alle Daten zurücksetzen, PGN-Export (Einzelpartie & gesammelt), JSON-Backup.
- [x] Hinweis auf möglichen Verlust lokaler Browserdaten inkl. Export-Funktion.

---

## 6. Analysefunktionen

- [x] Bereich **„Meine Partien“** (`/games`) mit Suche, Filtern (Modus, Ergebnis, Farbe, Analyse-Status, Varianten) & Sortierung.
- [x] **Interaktives Schachbrett (`ChessBoard`)**: Offline-SVG-Figuren, Drag & Drop + Klick-zu-Klick, Umwandlung, Drehen, Koordinaten, letzter Zug / Schach / Bewertungsbalken / Best-Move-SVG-Pfeile, Tastaturnavigation, Explore-Modus mit Live-Stockfish.
- [x] **Zug-für-Zug-Vollanalyse (`gameAnalyzer.ts`)**: Weiß-Perspektiven-Normierung, kein Vorzeichenfehler bei Schwarz, Matt-Übergänge, Zugklassifizierung (`best`, `excellent`, `good`, `inaccuracy`, `mistake`, `blunder`), eigene Genauigkeitsschätzung (klar gekennzeichnet).
- [x] **Bewertungsgraph (`EvalChart`)** mit Recharts, klickbar zum direkten Springen, Fehler-/Blunder-Markierungen.
- [x] **Kritische Momente**: Rein datenbasierte Zusammenfassung ohne erfundene Begründungen.
- [x] **Analyse-Warteschlange (`/analyses`)**: Batch-Analyse, Fortschritt, Pause/Abbruch, Übersicht gespeicherter Analysen.
- [x] Persistenz abgeschlossener Analysen in IndexedDB.

---

## 7. Statistiken und Rating-Auswertung

- [x] **Dashboard (`/`)**: Offizielle Chess.com-Ratings, bestes Rating, letzte & zuletzt analysierte Partien.
- [x] **Rating-Entwicklung**: Reale Verlaufsdaten aus den importierten Partien (ohne erfundene historische Werte).
- [x] **Spielerstatistiken**: Gesamtpartien, Siege/Remis/Niederlagen, Siegquote, Weiß vs. Schwarz, Ø Zuganzahl, Zeitkontrollen-Diagramm.
- [x] **Verbesserungsanalyse**: Ø ACPL, Genauigkeitsschätzung (klar getrennt von Chess.com), Phasenanalyse (Eröffnung/Mittelspiel/Endspiel).

---

## 8. Eröffnungsanalyse und Training

- [x] Lokale ECO-Eröffnungsdatenbank (`src/lib/openings/ecoDatabase.ts`) + PGN-Tags/`ECOUrl`.
- [x] **Eröffnungsstatistiken (`/openings`)**: Häufigste/stärkste/schwierigste Eröffnungen (Weiß/Schwarz/Alle), ehrlicher Stichprobenhinweis (`< 5` Partien), Eröffnungsfehler & Trend.
- [x] **Opening Trainer (`/training`)**: Repertoire-Baum aus eigenen Partien, interaktives Brett-Training, Stockfish-Tipp, Schwierigkeitsstufen (`Einsteiger`/`Mittel`/`Schwer`), Spaced Repetition & Fehlerpriorisierung in IndexedDB.

---

## 9. Benutzeroberfläche & Design

- [x] Apple-inspiriertes, ruhiges UI mit dezenten Glas-Effekten, weichen Rundungen, Hell-/Dunkel-/System-Modus.
- [x] Responsive Navigation (Desktop-Sidebar, mobile Bottom-Navigation).
- [x] Eigenständige Markenidentität (**SIGMAANALYSE**), vollständig auf Deutsch.

---

## 10. Hosting und Deployment

- [x] `vercel.json` & Next.js-Header (`Cache-Control: immutable` + `application/wasm`) konfiguriert.
- [x] Keine geheimen API-Keys oder lokalen `localhost`-URLs im Code.
- [x] `.gitignore` sauber gepflegt.
- [x] Code auf `https://github.com/Maxknuff/SIGMAANALYSE` (`main`) pushen.
- [ ] Vercel Hobby Deployment: **Offener Benutzer-Schritt** (keine Vercel-CLI-/Token-Anmeldung in dieser Umgebung vorhanden — `vercel.json` und `next.config.ts` sind vollständig vorbereitet; einfach Repo in Vercel Hobby importieren und ohne Env-Variablen deployen).

---

## 11. Tests und Fehlerbehebung

- [x] Unit-Tests (18/18 bestanden): Chess.com/PGN-Parsing, Varianten, Spieler-/Farb-/Ergebniserkennung, UCI-Parser (`cp` & `mate`), Perspektivenwechsel Weiß/Schwarz, Bewertungsverlust, Zugklassifizierung, Eröffnungsanalyse, Trainer.
- [x] Live-Check gegen offizielle Chess.com PubAPI (`hikaru` Profil & Stats).
- [x] Live-Check von **Stockfish 19 Lite WASM** (`depth 10`, `MultiPV 2`, `199 ms`).
- [x] TypeScript-Prüfung (`tsc --noEmit`: 0 Fehler).
- [x] ESLint-Prüfung (`npm.cmd run lint`: 0 Fehler, 0 Warnungen).
- [x] Produktionsbuild (`npm.cmd run build`): alle Routen & API-Endpunkte erfolgreich gebaut.
- [x] Lokaler Smoke-Test der gebauten Produktionsversion (alle Seiten `200`, Stockfish WASM `200` + `application/wasm` + `immutable`, Chess.com-Proxies inkl. `587` echter Partien aus `2026/11` & Fehlervalidierung `400`).
