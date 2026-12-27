# SIGMAANALYSE

Eine kostenlose, moderne und leistungsstarke Schach-Analyse- und Trainingsplattform mit **Chess.com-Integration** und **lokaler Stockfish-19-WASM-Engine** direkt im Browser.

> **Kein lokaler Server auf deinem PC · Keine kostenpflichtigen APIs · Keine laufenden DB- oder Hosting-Kosten.**

---

## Funktionen

- **Chess.com-Anbindung (offizielle Published Data API)**
  - Öffentliches Profil, Ratings (Rapid, Blitz, Bullet, Täglich), Bestes Rating & Bilanz
  - Sequenzieller Import mit Fortschrittsanzeige, Abbruch-Button, ETag/`304`-Caching & Rate-Limit-Backoff (`429`)
  - Import-Modi: Letzte Partien, Zeitraum, gesamte Spielhistorie, inkrementelles Update & manueller PGN-Import (Einzel-/Multi-PGN)
  - Automatische Duplikat-Erkennung und Varianten-Kennzeichnung (z. B. Chess960)
- **Stockfish 19 (WebAssembly, lokal im Browser)**
  - Zwei Leistungsstufen:
    - **Schnelle Analyse** (`stockfish-19-lite-single.wasm`, ~1,8 MB) — sofort startklar
    - **Starke Analyse** (`stockfish-19-single.wasm`, Voll-NNUE) — Lazy-Loading mit Download-Fortschritt und Browser-Cache (Cache API)
  - Läuft im eigenen Web Worker (UI friert nie ein), pausierbar und abbrechbar
  - Multi-Threaded-Zwang bewusst vermieden (kein COOP/COEP nötig — funktioniert zuverlässig in Chrome, Firefox, Safari & mobil)
- **Interaktive Partie-Analyse**
  - Hochwertiges, unabhängiges Schachbrett mit Offline-SVG-Figuren, Drag & Drop, Klick-zu-Klick, Tastaturnavigation (`←`, `→`, `↑`, `↓`, `F`), Bewertungsbalken & Best-Move-Pfeilen
  - Varianten frei auf dem Brett ausprobieren (Explore-Modus mit Live-Stockfish)
  - Korrekte Weiß-/Schwarz-Normalisierung (inkl. Matt-Bewertungen)
  - Zugklassifizierungen (`★ Bester`, `! Sehr guter`, `✓ Guter`, `?! Ungenauigkeit`, `? Fehler`, `?? Schwerer Fehler`)
  - Interaktiver Bewertungsgraph & rein datenbasierte kritische Momente
  - Genauigkeitswert explizit als **eigene Schätzung** gekennzeichnet (nicht identisch mit Chess.com)
- **Statistiken & Entwicklung**
  - Rating-Verlauf ausschließlich aus echten importierten Partien (keine erfundenen Werte)
  - Gesamtbilanz, Weiß vs. Schwarz, Zeitkontrollen, Ø Zuganzahl
  - Eigene Spielqualität nach Phasen (Eröffnung, Mittelspiel, Endspiel)
- **Eröffnungsanalyse & Opening Trainer**
  - Auswertung deiner eigenen Partien mit ehrlichem Stichprobenhinweis (`< 5` Partien)
  - Personalisierter Repertoire-Trainer direkt aus deinen Partien & Engine-Analysen mit Spaced Repetition und Fehlerpriorisierung
- **Datenschutz & lokale Speicherung**
  - Kein Benutzerkonto, kein Passwort, keine Cloud-Datenbank
  - Einstellungen in `localStorage`, Partien/Analysen/Trainer in `IndexedDB`, Engine-Dateien im Browser-Cache
  - Export als JSON-Backup & PGN

---

## Technologie-Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **chess.js** (Schachlogik & PGN)
- **stockfish** v19.0.2 (WASM, GPL-3.0)
- **Dexie.js** (IndexedDB)
- **Recharts** (Diagramme)
- **Vitest** (Unit-Tests)

---

## Lokale Entwicklung

```bash
npm install
npm run dev
```

Tests, Typecheck, Lint und Produktionsbuild:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

Die Stockfish-WASM-Dateien werden beim `postinstall` / `npm run build` automatisch über `scripts/copy-stockfish.mjs` aus `node_modules/stockfish/bin` nach `public/stockfish/` kopiert (und nicht als große Binärdateien ins Git-Repository eingecheckt).

---

## Hosting (Vercel Hobby — kostenlos)

1. Repository auf Vercel importieren: `https://github.com/Maxknuff/SIGMAANALYSE`
2. Framework-Preset: **Next.js** (wird automatisch erkannt, `vercel.json` ist enthalten)
3. Build Command: `npm run build`
4. Keine Environment-Variablen oder kostenpflichtigen Add-ons erforderlich.

---

## Lizenzen

- Eigener Projektcode: siehe [LICENSE](LICENSE).
- Drittanbieter-Lizenzen (insbesondere Stockfish **GPL-3.0**): siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
