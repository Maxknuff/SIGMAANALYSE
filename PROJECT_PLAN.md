# PROJECT_PLAN.md — SIGMA-ANALYSE (Lokale Windows-Desktop-Schachanalyse- & Trainingssoftware)

> Stand: 2026-12-27 | Repository: `Maxknuff/SIGMAANALYSE` (nicht `SIGMACHESS`) | Architektur: Electron 40 + React 19 + TypeScript + SQLite (`node:sqlite`) + Natives Stockfish 19 (Windows x64 Universal) + System-Tray-Hintergrundanalyse (letzte 500 Partien).

---

## 1. Bestandsaufnahme und Fehleranalyse (Ist-Zustand)

- [x] Bestehende Architektur, Abhängigkeiten und Git-Zustand (`main`, sauberer Tree) geprüft.
- [x] Ursachen für fehlende Trainingspartien analysiert (`minVisits=2`, `slice(0,300)`, `maxPly=14`, fehlender automatischer Rebuild, keine Diagnose).
- [x] Zugklassifizierungs-Defizite analysiert (`Brilliant` & `Okay` fehlten).
- [x] Eröffnungsdefizite dokumentiert (kein deutsches Eröffnungslexikon).
- [x] Systemressourcen und Compiler-Verfügbarkeit ermittelt (8 logische Kerne, 31,9 GB RAM, Node 24.12.0, Rust/MSVC nicht installiert).

## 2. Neue lokale Architektur (Desktop-Entscheidung)

*Begründung gegenüber Tauri 2:* Rust (`rustup`) und Visual Studio C++ Build Tools (MSVC) sind auf diesem Windows-System nicht installiert. Electron 40 bringt Node mit `node:sqlite`, `Tray`, `powerMonitor`, optionalem Autostart und nativer Kindprozess-Steuerung für Stockfish 19 ohne externen Compiler mit.

- [x] Electron-Main-Prozess (`electron/main.ts`), Preload-Bridge (`electron/preload.ts`) und typsichere IPC-API (`src/types/ipc.ts`) umgesetzt.
- [x] Vite-Build für die React-Renderer-Oberfläche (`vite.config.ts`, `index.html`, `src/main.tsx`, `HashRouter`) umgesetzt.
- [x] SQLite-Datenbankmodul (`electron/database.ts`) unter `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` im WAL-Modus mit Schema-Migrationen umgesetzt.
- [x] Veraltete Next.js-Dateien entfernt — saubere Einzelarchitektur.
- [x] Sicherheitskonzept (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP).

## 3. Stockfish-Integration (Native Windows-Engine)

- [x] Offizielles stabiles Release geprüft: **Stockfish 19 (`sf_19`)** (`stockfish-windows-x86-64-universal.zip`, 81,4 MB, HTTP-302-Download geprüft).
- [x] Automatischer Engine-Manager (`electron/stockfishManager.ts`): Prüft lokales Vorhandensein, lädt offizielles Release herunter, entpackt via PowerShell `Expand-Archive`, führt UCI-Handshake-Test aus, speichert Version & GPL-Lizenzpfad.
- [x] Native UCI-Engine-Klasse (`electron/stockfishEngine.ts`): `Threads`, `Hash`, `MultiPV`, `depth`/`movetime`, sauberes `stop`/`quit`, Fehlerbehandlung.
- [x] Laufzeit-Ressourcenerkennung (`os.cpus().length`, `os.totalmem()`, `os.freemem()`).
- [x] 4 Ressourcenprofile (**Leise**, **Ausgewogen**, **Schnell**, **Maximal**) + manuelle Werte + 3 Intensitäten (**Schnell**, **Standard**, **Tiefgehend**).

## 4. Chess.com-Import (Offizielle Published Data API)

- [x] Main-Prozess-Client (`electron/chesscomClient.ts`) mit `User-Agent`, ETag/`If-None-Match` (`304`), `Last-Modified`, `429 Retry-After`-Backoff & serieller Verarbeitung.
- [x] Standard-Erstimport: **zeitlich neueste 500 unterstützte Partien** (mit realen `hikaru`-Partien verifiziert: `30/30`, `newest-first = true`).
- [x] Duplikat-Verhinderung per URL/Hash.
- [x] Unterstützung für Blitz, Bullet, Rapid, Täglich; klare Varianten-Kennzeichnung (z. B. Chess960).
- [x] PGN-Import mit Unterstützung für `[%eval ...]`, `[%clk ...]`, Kommentare & ehrlicher Datenquellen-Kennzeichnung (`chesscom_game_only` vs. `chesscom_annotated_pgn` vs. `local_stockfish`).
- [x] Periodischer Hintergrund-Sync inkl. Hinweis zu Chess.com-API-Caching.

## 5. Hintergrundanalyse (bis zu 500 Partien) & System-Tray

- [x] Persistente Analysewarteschlange in SQLite (`analysis_queue`).
- [x] Modus A (neue Partien bevorzugt) & Modus B → A (rückwirkend neueste 500, dann Watch-Modus).
- [x] Neueste Partien zuerst (`ORDER BY priority DESC, end_time DESC`).
- [x] Kontinuierliche Speicherung des laufenden Ply-Fortschritts; automatische Wiederherstellung unterbrochener `'running'`-Einträge nach Neustart (per Unit-/Integrationstest verifiziert!).
- [x] System-Tray mit Öffnen / Warteschlange / Pausieren / Fortsetzen / Status / Vollständig beenden.
- [x] Optionaler Windows-Autostart (standardmäßig **aus**).
- [x] Energiesparmodus-Steuerung (`powerMonitor` `suspend`/`resume`).

## 6. Analyse einzelner Partien

- [x] Interaktives Offline-SVG-Schachbrett (Drag & Drop, Klick, Tastatur, Drehen, Umwandlung, Explore-Modus mit nativem Live-Stockfish).
- [x] Bewertung vor/nach, empfohlener Zug, Verlust, MultiPV, Suchtiefe — korrekte Weiß-/Schwarz-Normalisierung inkl. Mattstellungen.
- [x] Klickbarer Bewertungsgraph (`EvalChart`) & datenbasierte kritische Momente.

## 7. Zugklassifizierung (8 eindeutige Kategorien)

- [x] 8 gegenseitig ausschließende Kategorien: **Brilliant**, **Bester Zug**, **Sehr guter Zug**, **Guter Zug**, **Okay**, **Ungenauigkeit**, **Fehler**, **Blunder**.
- [x] **Brilliant** ausdrücklich als vollständiger Text ausgeschrieben.
- [x] Ergebnisfenster am Partieende mit exakter Summenprüfung — Hauptansicht für **eigene Züge**, umschaltbar auf Gegner / Beide.
- [x] Transparent als eigene SIGMA-ANALYSE-Einstufung gekennzeichnet.

## 8. Brilliant-Erkennung

- [x] Transparente Materialopfer- & Taktik-Regel (`detectMaterialSacrifice` in `src/lib/chess/evalMath.ts`).
- [x] Geprüft mit echtem Opfer (Greek Gift `Bxh7+` → `brilliant`) & normalem bestem Zug (`1. e4` → `best`, kein zufälliges Brilliant).

## 9. Persönliche Statistiken & Dashboard

- [x] Offizielle Chess.com-Ratings & realer Rating-Verlauf aus importierten Partien.
- [x] Gesamtbilanz, Siegquote, Weiß vs. Schwarz, Zeitkontrollen, Ø Zuganzahl.
- [x] Analyse-Statistiken inkl. **Brilliant**, Beste, Sehr gut, Gut, Okay, Ungenauigkeiten, Fehler, Blunder, ACPL & offene Partien.

## 10. Eröffnungsanalyse

- [x] Erkennung über PGN-Tags, ECO, `ECOUrl` & lokale ECO-Datenbank.
- [x] Statistiken inkl. Farbe, Ø Rating, Bilanz, ACPL & Stichprobenhinweis (`< 5` Partien).

## 11. Eröffnungslexikon & Erklärungen

- [x] Deutsches Eröffnungslexikon (`src/lib/openings/openingEncyclopedia.ts`) mit 20+ großen Familien.
- [x] Alle 7 Pflichtabschnitte inkl. interaktivem Brett und **7. Eigene Partien** (häufigste Zugfolgen, Fehler, Beispielpartien).

## 12. Trainingssystem (Reparatur & Erweiterung)

- [x] Ursachen vollständig behoben (`minVisits=2`, `slice(0,300)`, `maxPly=14`, fehlendes Rebuild).
- [x] Transparente **Trainings-Diagnose** (Importiert → Geeignet → Analysiert → Verarbeitet → Positionen → Ausgeschlossene Partien mit Begründung).
- [x] Eigene Fehler-, Taktik-, Verteidigungs-, Endspiel- & Eröffnungsaufgaben mit Stockfish-Tipp & Spaced Repetition.

## 13. Dark Mode & 14. Benutzeroberfläche

- [x] Hell-, Dunkel- & Systemstandard-Modus dauerhaft gespeichert (`@custom-variant dark` + OS-Listener).
- [x] Apple-inspiriertes, ruhiges Desktop-Design mit Glas-Effekten, Blur und klarer Sidebar inkl. Live-Warteschlangen-Status.

## 15. Speicherung & 16. Analysemanagement

- [x] SQLite-Backup/Wiederherstellung, JSON-Export, PGN-Export, Ordner öffnen, Einzelpartie löschen, Reset.
- [x] Dedizierte Seite **Analysewarteschlange** (`/analyses`) mit Start/Pause/Fortsetzen/Abbrechen/Vorziehen/Neu/Reset.

## 17. Tests & 18. Windows-Installation

- [x] TypeScript (`tsc --noEmit` + `tsc -p tsconfig.electron.json --noEmit`): 0 Fehler.
- [x] ESLint (`npm.cmd run lint`): 0 Fehler, 0 Warnungen.
- [x] Unit- & SQLite-Integrationstests (`npm.cmd test`): 5/5 Dateien, **20/20 Tests bestanden**.
- [x] Live-Integrationstest mit echten Chess.com-Partien (`hikaru`, 30 neueste → 30/30 verarbeitet, 183 Trainingskarten, 0 Auslassungen).
- [x] Vite-Renderer- & esbuild-Electron-Build (`npm.cmd run build`): erfolgreich.
- [x] Windows-Installer (`release\SIGMA-ANALYSE Setup 2.0.0.exe`, 105,75 MB) & Portable `.exe` (`release\SIGMA-ANALYSE-Portable-2.0.0.exe`, 95,75 MB) erfolgreich gebaut.
- [x] Smoke-Test der gepackten `.exe`: startet sauber (`pid` läuft, `82,2 MB`), legt `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite` (WAL-Modus) und `stockfish/`-Ordner korrekt an.
- [x] Änderungen sauber committet & auf `Maxknuff/SIGMAANALYSE` (`main`) gepusht.
