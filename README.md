# SIGMA-ANALYSE

Eine **lokale, kostenlose Windows-Schachanalyse- und Trainingssoftware** mit direkter **Chess.com-Integration**, nativer **Stockfish-19-Engine (Multi-Thread)**, persistenter **SQLite-Datenbank**, **System-Tray-Hintergrundanalyse (letzte 500 Partien)**, 8-stufiger Zugklassifizierung inkl. ausgeschriebenem **Brilliant**, deutschem **Eröffnungslexikon** und repariertem **Trainingssystem**.

> **Keine Cloud-Datenbank · Kein Abo · Keine externen Analyse-Server · Deine Partien bleiben auf deinem PC.**

---

## Architektur (Local-First)

- **Desktop-Rahmen:** Electron 40 + System-Tray + `powerMonitor` (Energiesparmodus) + optionaler Autostart (standardmäßig **aus**)
- **Oberfläche:** React 19 + TypeScript + Tailwind CSS v4 + Vite + Recharts (Hell-, Dunkel- & Systemmodus)
- **Datenbank:** Lokales **SQLite** (`node:sqlite` im WAL-Modus) unter `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite`
- **Schachengine:** **Natives Stockfish 19 (Windows x64 Universal)** — wird beim ersten Start automatisch aus dem offiziellen GitHub-Release heruntergeladen, entpackt, per UCI-Handshake geprüft und lokal gespeichert (GPL-3.0).
- **Datenquelle:** Ausschließlich offizielle öffentliche **Chess.com Published Data API** (`/pub/player/{username}`, `/stats`, `/games/archives`, `/games/{YYYY}/{MM}`).

---

## Kernfunktionen

1. **Automatische 500-Partien-Hintergrundanalyse**
   - Importiert beim ersten Start die zeitlich **neuesten 500 unterstützten Partien** (bzw. alle, falls < 500).
   - **Modus B → A:** Analysiert rückwirkend zuerst die neuesten Partien bis zur ältesten im gewählten Zeitraum und geht danach automatisch in die Überwachung neuer Partien über.
   - Persistente SQLite-Warteschlange: überlebt Fensterschließen (System-Tray), Energiesparmodus und Windows-Neustarts.
2. **Ressourcenverwaltung**
   - Erkannte Systemressourcen zur Laufzeit (`CPU-Threads`, `RAM`).
   - 4 Profile: **Leise**, **Ausgewogen**, **Schnell**, **Maximal** (+ manuelle Anpassung von Threads, Hash MB, Suchtiefe, Suchzeit, MultiPV).
3. **8 eindeutige Zugklassifizierungen (inkl. Brilliant)**
   - **Brilliant** (ausdrücklich als Text ausgeschrieben, eigene transparente Opfer-/Taktik-Regel)
   - **Bester Zug**, **Sehr guter Zug**, **Guter Zug**, **Okay**, **Ungenauigkeit**, **Fehler**, **Blunder**
   - Hauptauswertung am Partieende für deine eigenen Züge (umschaltbar auf Gegner / Beide) mit exakter Summenprüfung.
   - Klare Kennzeichnung der Datenquelle: *Chess.com-Spieldaten*, *Importierte PGN-Analyse (`[%eval]`)* oder *Lokale Stockfish-Analyse*.
4. **Eröffnungsanalyse & Deutsches Lexikon**
   - Statistiken mit ehrlichem Stichprobenhinweis (`< 5` Partien).
   - Klick auf eine Eröffnung öffnet eine ausführliche deutsche Erklärung mit Brettansicht, Zielen, Spielplänen, häufigen Fehlern, Varianten und Verknüpfung zu deinen eigenen Partien.
5. **Repariertes Trainingssystem mit Diagnose**
   - Berücksichtigt **alle** geeigneten importierten Partien (ohne stilles `minVisits=2`- oder `300`-Karten-Limit).
   - Zeigt eine transparente **Diagnoseübersicht** (Importiert → Geeignet → Analysiert → Verarbeitet → Ausgeschlossene Partien mit Begründung).
   - Eröffnungstraining, Taktik-/Fehleraufgaben, Verteidigungs- und Endspielaufgaben aus deinen echten Partien + Stockfish-Tipp & Spaced Repetition.

---

## Installation & Start

### Variante A: Fertiger Windows-Installer / Portable `.exe`
Nach `npm run dist:win` liegen im Ordner `release/`:
- **Installer:** `release/SIGMA-ANALYSE Setup 2.0.0.exe` (Desktop- & Startmenü-Verknüpfung)
- **Portable:** `release/SIGMA-ANALYSE-Portable-2.0.0.exe` (ohne Installation startbar)

### Variante B: Direktstart aus dem Projektordner
Doppelklick auf **`start-desktop.bat`** oder im Terminal:
```bash
npm install
npm start
```

### Tests, Typecheck, Lint & Build
```bash
npm run typecheck
npm test
npm run lint
npm run build
npm run dist:win
```

---

## Wo liegen deine lokalen Daten?

- **SQLite-Datenbank:** `%APPDATA%\SIGMA-ANALYSE\sigma-analyse.sqlite`
- **Native Stockfish-Engine:** `%APPDATA%\SIGMA-ANALYSE\stockfish\`
- In der App unter **Einstellungen & Engine → Ordner öffnen** direkt erreichbar. Backup/Wiederherstellung als `.sqlite`, JSON-Export und PGN-Export sind integriert.

---

## Lizenzen

- Projektcode: siehe [LICENSE](LICENSE).
- Stockfish (**GPL-3.0**) & weitere Open-Source-Bibliotheken: siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
