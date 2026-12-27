<div align="center">

# ♟️ SIGMA-ANALYSE

**Lokale, kostenlose Windows-Schachanalyse- und Trainingssoftware**  
*Mit vollständiger Chess.com-Historie, nativer Stockfish-19-Engine, SQLite-Speicherung, Brilliant-Erkennung & eigenem Trainingssystem.*

[![Release](https://img.shields.io/github/v/release/Maxknuff/SIGMAANALYSE?style=flat-square&color=0071e3)](https://github.com/Maxknuff/SIGMAANALYSE/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6?style=flat-square&logo=windows)](https://github.com/Maxknuff/SIGMAANALYSE/releases/latest)
[![Engine](https://img.shields.io/badge/Engine-Stockfish%2019%20(GPL--3.0)-10b981?style=flat-square)](https://github.com/official-stockfish/Stockfish)
[![Last Commit](https://img.shields.io/github/last-commit/Maxknuff/SIGMAANALYSE?style=flat-square&color=64748b)](https://github.com/Maxknuff/SIGMAANALYSE/commits/main)
[![License](https://img.shields.io/github/license/Maxknuff/SIGMAANALYSE?style=flat-square)](LICENSE)

[**Download (Latest Release)**](https://github.com/Maxknuff/SIGMAANALYSE/releases/latest) ·
[**Changelog**](CHANGELOG.md) ·
[**Projektstatus**](PROJECT_STATUS.md) ·
[**Fehler melden**](https://github.com/Maxknuff/SIGMAANALYSE/issues)

</div>

---

## 📋 Inhaltsverzeichnis

- [Über SIGMA-ANALYSE](#-über-sigma-analyse)
- [Features](#-features)
- [Screenshots](#-screenshots)
- [Installation & Update](#-installation--update)
- [Systemanforderungen](#-systemanforderungen)
- [Technologie-Stack](#-technologie-stack)
- [Datenschutz & lokale Datenspeicherung](#-datenschutz--lokale-datenspeicherung)
- [Entwicklung & Build](#-entwicklung--build)
- [Fehlerbehebung](#-fehlerbehebung)
- [Versionen & Releases](#-versionen--releases)
- [Lizenzen](#-lizenzen)

---

## 🎯 Über SIGMA-ANALYSE

**SIGMA-ANALYSE** ist eine unabhängige **Local-First Windows-Desktop-Anwendung** für Schachspieler, die ihre eigenen Chess.com-Partien **ohne Abo, ohne Cloud-Datenbank und ohne Übertragung an externe Analyse-Server** gründlich auswerten und gezielt verbessern möchten.

Die gesamte Positionsberechnung läuft lokal auf deinem eigenen Computer mit **nativem Stockfish 19** — standardmäßig ressourcenschonend (`1 Thread`, `128 MB Hash`, `BELOW_NORMAL`, `≤ 10 %` zeitgemittelter CPU-Anteil).

---

## ✨ Features

| Bereich | Implementierte Funktionen |
| --- | --- |
| **Chess.com-Vollimport** | Offizielle Published Data API (kein Login, kein Passwort). Importiert **alle verfügbaren Partien** ohne 500-Limit in absturzsicheren **9er-Blöcken** mit persistenten Checkpoints, Retry bei HTTP `429`/`500`/`502`, Einzelfehler-Isolation (`import_errors`) und `mode: 'resume'`. |
| **Top-10-Detailanalyse** | Fokussiert die automatische Stockfish-Analyse auf deine **10 neuesten Partien** (P1: neueste Partie, P2: restliche 9, `MultiPV ≥ 2`). Ältere Partien bleiben vollständig für Statistiken erhalten; manuelle Detailanalysen sind jederzeit möglich. |
| **8 Zugklassifizierungen & Brilliant** | Ausgeschriebenes **Brilliant** (eigene transparente Opfer-/Taktik-Regel für Weiß & Schwarz), *Bester Zug*, *Sehr guter Zug*, *Guter Zug*, *Okay*, *Ungenauigkeit*, *Fehler*, *Blunder* — inklusive Highlight-Karte und Sprung aufs Brett. |
| **Statistiken & Rating-Verlauf** | Getrennt für **Rapid**, **Blitz** & **Bullet** mit gleitenden Zeitraumfiltern (**Letzte 24 Std.**, 48h, 7T, 1M, 6M, 1J, Alle). Echte Zeitstempel-Achse mit **Uhrzeiten**, Rating-Delta, Gewinnquote, Weiß/Schwarz-Bilanz, separater Genauigkeit (`%`) und erklärtem **ACPL (`CP`)**. |
| **Kompakter Eröffnungsbereich** | Fokussiert standardmäßig auf deine **häufigsten gespielten Eröffnungen** (Tabs: Häufigste, Weiß, Schwarz, Kürzlich, **Favoriten**), optionale Gesamtliste, deutsche Erklärungen & interaktives Schritt-für-Schritt-Beispielbrett. |
| **Paginiertes Trainingssystem** | Nutzt alle gültigen Partien & tausende gespeicherte Trainingspositionen ohne Einfrieren (SQL-Pagination, Indizes, Diagnoseansicht, Spaced Repetition). |
| **Sidebar, Suche & Glocke** | Einklappbare linke Sidebar (inkl. Mobile-Drawer), sofortige SQLite-Gegnersuche (z. B. nach Gegnername, Eröffnung, Datum, Ergebnis), Profil-Menü unten sowie Benachrichtigungsglocke mit deduplizierten **Brilliant**-Alerts (`/games/:id?ply=N`). |
| **Analyse teilen** | Datenschutzfreundlicher Einzelpartie-Export als **eigenständige interaktive HTML-Datei** (offline im Browser nutzbar mit Schachbrett & Graph), **annotiertes PGN** (`[%eval]`, `[%clk]`) oder **PDF**. |
| **Feedback & Diagnose** | Lokales Tool (`/feedback`) zur Erstellung strukturierter Diagnosepakete (**ZIP**, **JSON**, **Markdown**) inkl. Logs, automatischer Benutzernamen-Schwärzung (`PLAYER_REDACTED`) und Pflicht-Vorschau vor dem Export. |
| **Kontrolle & Shutdown** | Klick auf **X** beendet die Anwendung standardmäßig **vollständig** (inkl. Stockfish-Prozess & SQLite-WAL-Flush). In der Warteschlange gibt es *Pausieren*, *Fortsetzen*, *Aktuelle abbrechen*, *Alle Analysen abbrechen* und *Alle Hintergrundaufgaben abbrechen*. |

> *Hinweis: Die Klassifizierungen (inkl. Brilliant) und Genauigkeits-Schätzungen sind transparente, unabhängige Metriken von SIGMA-ANALYSE und nicht identisch mit den proprietären Formeln von Chess.com.*

---

## 🖼️ Screenshots

Die Galerie ist im Ordner [`docs/screenshots/`](docs/screenshots/README.md) vorbereitet:

| Ansicht | Datei |
| --- | --- |
| Dashboard & Rating-Verlauf | `docs/screenshots/dashboard.png` *(folgt)* |
| Partieanalyse & Brilliant-Highlight | `docs/screenshots/game-analysis.png` *(folgt)* |
| Eröffnungen & Beispielbrett | `docs/screenshots/openings.png` *(folgt)* |
| Trainingssystem | `docs/screenshots/training.png` *(folgt)* |
| Statistiken & Zeitraumfilter | `docs/screenshots/statistics.png` *(folgt)* |
| Einstellungen, Engine-Diagnose & Feedback | `docs/screenshots/settings.png` *(folgt)* |

*(Es werden bewusst keine künstlichen oder veralteten Platzhalter-Bilder verwendet — Details zum Hinzufügen echter Aufnahmen stehen in [`docs/screenshots/README.md`](docs/screenshots/README.md).)*

---

## 📥 Installation & Update

1. Öffne die [**GitHub-Releases-Seite**](https://github.com/Maxknuff/SIGMAANALYSE/releases/latest).
2. Lade eine der beiden Dateien herunter:
   - **`SIGMA-ANALYSE.Setup.<version>.exe`** — klassischer Windows-Installer (Desktop- & Startmenü-Verknüpfung).
   - **`SIGMA-ANALYSE-Portable-<version>.exe`** — ohne Installation direkt ausführbar.
3. **Bei einem Update:** Beende bitte vorher eine eventuell noch laufende ältere Version (über **X** bzw. System-Tray → *Programm vollständig beenden*). Deine lokale Datenbank unter `%APPDATA%\SIGMA-ANALYSE\` bleibt bei jedem Update **vollständig erhalten**.
4. Beim ersten Start lädt SIGMA-ANALYSE die offizielle native **Stockfish-19-Engine** automatisch herunter, entpackt sie und testet den UCI-Handshake.

---

## 💻 Systemanforderungen

- **Betriebssystem:** Windows 10 oder Windows 11 (64-Bit / x64)
- **Arbeitsspeicher:** mindestens 4 GB RAM (empfohlen: 8 GB+ für tiefere Analysen)
- **Speicherplatz:** ca. 250 MB für App + Stockfish 19 + lokale Datenbank
- **Internet:** nur für den Chess.com-Partienimport und den einmaligen Stockfish-Download erforderlich (Analyse & Nachspielen funktionieren vollständig offline).

---

## 🛠️ Technologie-Stack

- **Desktop-Framework:** [Electron 40](https://www.electronjs.org/) (`contextIsolation`, `sandbox`, `powerMonitor`)
- **Frontend:** [React 19](https://react.dev/), TypeScript 5.9, [Tailwind CSS v4](https://tailwindcss.com/), [Vite 7](https://vite.dev/), [Recharts 3](https://recharts.org/), [Lucide Icons](https://lucide.dev/)
- **Schachlogik:** [chess.js](https://github.com/jhlywa/chess.js)
- **Datenbank:** Eingebettetes **SQLite** über `node:sqlite` (WAL-Modus, Schema v5 mit automatischen Vorab-Backups)
- **Engine:** Natives **Stockfish 19** (Windows x64 Universal, UCI-Protokoll, GPL-3.0)
- **Tests:** [Vitest](https://vitest.dev/), ESLint 9, TypeScript Strict Mode

---

## 🔒 Datenschutz & lokale Datenspeicherung

Alle Daten liegen ausschließlich lokal auf deinem Windows-PC:

- **Zentrale Datenbank:** `%APPDATA%\SIGMA-ANALYSE\sigma-analysis.db`
- **Engine-Dateien:** `%APPDATA%\SIGMA-ANALYSE\stockfish\`
- **Diagnose-Logs:** `%APPDATA%\SIGMA-ANALYSE\logs\sigma-analyse.log`

Es werden **keine Passwörter, Tokens oder Zugangsdaten** benötigt oder gespeichert. Beim Export über **Feedback & Diagnose** wird dein Chess.com-Benutzername standardmäßig durch `PLAYER_REDACTED` ersetzt; es erfolgt keinerlei automatische Übertragung an externe Server.

---

## 👨‍💻 Entwicklung & Build

```bash
# Abhängigkeiten installieren
npm install

# TypeScript, Linter & Tests ausführen
npm run typecheck
npm run lint
npm test

# Anwendung lokal bauen & starten
npm start

# Windows-Installer (.exe) & Portable bauen
npm run dist:win
```

Verbindliche Projekt- & Übergabedateien für die Weiterentwicklung:
- [`PROJECT_STATUS.md`](PROJECT_STATUS.md) — aktueller Projektstand
- [`PROJECT_CHECKLIST.md`](PROJECT_CHECKLIST.md) — ID-basierte Aufgaben-Checkliste
- [`AGENT_HANDOFF.md`](AGENT_HANDOFF.md) — Wiederaufnahme für neue Agent-Sitzungen
- [`DECISIONS.md`](DECISIONS.md) — dokumentierte Architekturentscheidungen

---

## 🩺 Fehlerbehebung

- **Alte Version läuft noch nach dem Update:** Im System-Tray rechts unten auf das Symbol klicken → **„Programm vollständig beenden“** (ab `v2.4.0` beendet das normale **X** die App standardmäßig komplett).
- **Ein Chess.com-Archiv schlägt fehl (`HTTP 429`/`502`):** Der Importer überspringt das einzelne Archiv kontrolliert, speichert alle übrigen 9er-Blöcke und erlaubt jederzeit **„Import fortsetzen“** unter *Einstellungen*.
- **Frische Partie fehlt noch:** Die öffentliche Chess.com-API cached Antworten kurzzeitig; einfach nach einigen Minuten auf **„Neue Partien synchronisieren“** klicken.
- **Problem reproduzieren / melden:** Unter **Feedback & Diagnose** (`/feedback`) ein anonymisiertes ZIP-Diagnosepaket erstellen.

---

## 🏷️ Versionen & Releases

Alle offiziellen Versionen inklusive Windows-Installer und portabler EXE findest du unter [**GitHub Releases**](https://github.com/Maxknuff/SIGMAANALYSE/releases).  
Die detaillierte Historie steht in [`CHANGELOG.md`](CHANGELOG.md).

---

## 📄 Lizenzen

- Quellcode dieses Projekts: siehe [`LICENSE`](LICENSE).
- Eingebundene Drittanbieter-Software, insbesondere **Stockfish (GPL-3.0)**: siehe [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) und `public/stockfish/STOCKFISH_LICENSE.txt`.
