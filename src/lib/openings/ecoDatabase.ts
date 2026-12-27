export interface EcoEntry {
  eco: string;
  name: string;
  moves: string; // SAN sequence without move numbers
}

/**
 * Compact, verified local ECO opening database (common mainlines and variations).
 * Used as fallback when a game lacks explicit PGN Opening/ECOUrl tags.
 * Never invents names for positions that do not match an entry.
 */
export const ECO_ENTRIES: EcoEntry[] = [
  // Open Games (1.e4 e5)
  { eco: 'C50', name: 'Italienische Partie', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { eco: 'C53', name: 'Italienische Partie (Giuoco Piano)', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5' },
  { eco: 'C54', name: 'Italienische Partie (Giuoco Piano, c3)', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3' },
  { eco: 'C55', name: 'Zweispringerspiel im Nachzuge', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6' },
  { eco: 'C57', name: 'Zweispringerspiel (Fried-Liver-/Traxler-Komplex)', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5' },
  { eco: 'C51', name: 'Evans-Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4' },
  { eco: 'C60', name: 'Spanische Partie (Ruy Lopez)', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { eco: 'C65', name: 'Spanische Partie (Berliner Verteidigung)', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6' },
  { eco: 'C68', name: 'Spanische Partie (Abtauschvariante)', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6' },
  { eco: 'C70', name: 'Spanische Partie (Morphy-Verteidigung)', moves: 'e4 e5 Nf3 Nc6 Bb5 a6' },
  { eco: 'C78', name: 'Spanische Partie (Archangelsk / Geschlossen)', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O' },
  { eco: 'C44', name: 'Schottische Partie', moves: 'e4 e5 Nf3 Nc6 d4' },
  { eco: 'C45', name: 'Schottische Partie (Hauptvariante)', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4' },
  { eco: 'C46', name: 'Dreispringerspiel', moves: 'e4 e5 Nf3 Nc6 Nc3' },
  { eco: 'C47', name: 'Vierspringerspiel', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6' },
  { eco: 'C42', name: 'Russische Verteidigung (Petroff)', moves: 'e4 e5 Nf3 Nf6' },
  { eco: 'C41', name: 'Philidor-Verteidigung', moves: 'e4 e5 Nf3 d6' },
  { eco: 'C40', name: 'Königsspringerspiel (Lettisch/Damiano)', moves: 'e4 e5 Nf3' },
  { eco: 'C30', name: 'Königsgambit', moves: 'e4 e5 f4' },
  { eco: 'C25', name: 'Wiener Partie', moves: 'e4 e5 Nc3' },
  { eco: 'C23', name: 'Läuferspiel', moves: 'e4 e5 Bc4' },
  { eco: 'C21', name: 'Mittelgambit / Dänisches Gambit', moves: 'e4 e5 d4' },
  { eco: 'C20', name: 'Offene Partie', moves: 'e4 e5' },

  // Semi-Open Games (1.e4)
  { eco: 'B20', name: 'Sizilianische Verteidigung', moves: 'e4 c5' },
  { eco: 'B21', name: 'Sizilianisch (Smith-Morra- / Grand-Prix-Komplex)', moves: 'e4 c5 f4' },
  { eco: 'B22', name: 'Sizilianisch (Alapin-Variante)', moves: 'e4 c5 c3' },
  { eco: 'B23', name: 'Sizilianisch (Geschlossen)', moves: 'e4 c5 Nc3' },
  { eco: 'B27', name: 'Sizilianisch (Hyperakzelerierter Drachen)', moves: 'e4 c5 Nf3 g6' },
  { eco: 'B30', name: 'Sizilianisch (Rossolimo-Komplex)', moves: 'e4 c5 Nf3 Nc6' },
  { eco: 'B31', name: 'Sizilianisch (Rossolimo-Angriff)', moves: 'e4 c5 Nf3 Nc6 Bb5' },
  { eco: 'B32', name: 'Sizilianisch (Offen, 2...Nc6)', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4' },
  { eco: 'B35', name: 'Sizilianisch (Beschleunigter Drachen)', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6' },
  { eco: 'B40', name: 'Sizilianisch (2...e6)', moves: 'e4 c5 Nf3 e6' },
  { eco: 'B41', name: 'Sizilianisch (Kan-Variante)', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6' },
  { eco: 'B44', name: 'Sizilianisch (Taimanow-Variante)', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6' },
  { eco: 'B50', name: 'Sizilianisch (2...d6)', moves: 'e4 c5 Nf3 d6' },
  { eco: 'B54', name: 'Sizilianisch (Offen, 2...d6)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4' },
  { eco: 'B70', name: 'Sizilianisch (Drachen-Variante)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { eco: 'B90', name: 'Sizilianisch (Najdorf-Variante)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { eco: 'C00', name: 'Französische Verteidigung', moves: 'e4 e6' },
  { eco: 'C01', name: 'Französisch (Abtauschvariante)', moves: 'e4 e6 d4 d5 exd5' },
  { eco: 'C02', name: 'Französisch (Vorstoßvariante)', moves: 'e4 e6 d4 d5 e5' },
  { eco: 'C03', name: 'Französisch (Tarrasch-Variante)', moves: 'e4 e6 d4 d5 Nd2' },
  { eco: 'C10', name: 'Französisch (Paulsen/Rubinstein)', moves: 'e4 e6 d4 d5 Nc3' },
  { eco: 'C11', name: 'Französisch (Klassisch)', moves: 'e4 e6 d4 d5 Nc3 Nf6' },
  { eco: 'C15', name: 'Französisch (Winawer-Variante)', moves: 'e4 e6 d4 d5 Nc3 Bb4' },
  { eco: 'B10', name: 'Caro-Kann-Verteidigung', moves: 'e4 c6' },
  { eco: 'B12', name: 'Caro-Kann (Vorstoßvariante)', moves: 'e4 c6 d4 d5 e5' },
  { eco: 'B13', name: 'Caro-Kann (Abtauschvariante)', moves: 'e4 c6 d4 d5 exd5 cxd5' },
  { eco: 'B15', name: 'Caro-Kann (Hauptvariante)', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4' },
  { eco: 'B18', name: 'Caro-Kann (Klassische Variante)', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
  { eco: 'B01', name: 'Skandinavische Verteidigung', moves: 'e4 d5' },
  { eco: 'B02', name: 'Aljechin-Verteidigung', moves: 'e4 Nf6' },
  { eco: 'B06', name: 'Moderne Verteidigung', moves: 'e4 g6' },
  { eco: 'B07', name: 'Pirc-Verteidigung', moves: 'e4 d6 d4 Nf6' },
  { eco: 'B00', name: 'Königsbauern-Eröffnung', moves: 'e4' },

  // Closed Games (1.d4 d5)
  { eco: 'D06', name: 'Damengambit', moves: 'd4 d5 c4' },
  { eco: 'D10', name: 'Slawische Verteidigung', moves: 'd4 d5 c4 c6' },
  { eco: 'D20', name: 'Angenommenes Damengambit', moves: 'd4 d5 c4 dxc4' },
  { eco: 'D30', name: 'Abgelehntes Damengambit', moves: 'd4 d5 c4 e6' },
  { eco: 'D35', name: 'Abgelehntes Damengambit (Abtauschvariante)', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5' },
  { eco: 'D43', name: 'Halbslawische Verteidigung', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6' },
  { eco: 'D02', name: 'Londoner System', moves: 'd4 d5 Nf3 Nf6 Bf4' },
  { eco: 'D02', name: 'Londoner System', moves: 'd4 Nf6 Bf4 d5' },
  { eco: 'D00', name: 'Londoner System (2.Bf4)', moves: 'd4 d5 Bf4' },
  { eco: 'D00', name: 'Damenbauern-Eröffnung', moves: 'd4 d5' },
  { eco: 'D04', name: 'Colle-System', moves: 'd4 d5 Nf3 Nf6 e3' },
  { eco: 'D01', name: 'Richter-Veresow / Jobava-London', moves: 'd4 d5 Nc3 Nf6 Bf4' },

  // Indian Defenses (1.d4 Nf6)
  { eco: 'E60', name: 'Königsindische Verteidigung', moves: 'd4 Nf6 c4 g6' },
  { eco: 'E61', name: 'Königsindisch (Klassisch)', moves: 'd4 Nf6 c4 g6 Nc3 Bg7' },
  { eco: 'D80', name: 'Grünfeld-Indische Verteidigung', moves: 'd4 Nf6 c4 g6 Nc3 d5' },
  { eco: 'E20', name: 'Nimzo-Indische Verteidigung', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { eco: 'E12', name: 'Damenindische Verteidigung', moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { eco: 'E00', name: 'Katalanische Eröffnung', moves: 'd4 Nf6 c4 e6 g3' },
  { eco: 'A57', name: 'Wolga- / Benko-Gambit', moves: 'd4 Nf6 c4 c5 d5 b5' },
  { eco: 'A60', name: 'Moderne Benoni-Verteidigung', moves: 'd4 Nf6 c4 c5 d5 e6' },
  { eco: 'A45', name: 'Trompowsky-Angriff', moves: 'd4 Nf6 Bg5' },
  { eco: 'A45', name: 'Indische Verteidigung', moves: 'd4 Nf6' },
  { eco: 'A80', name: 'Holländische Verteidigung', moves: 'd4 f5' },
  { eco: 'A40', name: 'Damenbauern-Eröffnung', moves: 'd4' },

  // Flank Openings
  { eco: 'A10', name: 'Englische Eröffnung', moves: 'c4' },
  { eco: 'A20', name: 'Englische Eröffnung (1...e5)', moves: 'c4 e5' },
  { eco: 'A30', name: 'Englische Eröffnung (Symmetrisch)', moves: 'c4 c5' },
  { eco: 'A04', name: 'Réti- / Zukertort-Eröffnung', moves: 'Nf3' },
  { eco: 'A06', name: 'Réti-Eröffnung (1...d5)', moves: 'Nf3 d5' },
  { eco: 'A07', name: 'Königsindischer Angriff', moves: 'Nf3 d5 g3' },
  { eco: 'A02', name: 'Bird-Eröffnung', moves: 'f4' },
  { eco: 'A01', name: 'Nimzowitsch-Larsen-Angriff', moves: 'b3' },
  { eco: 'A00', name: 'Polnische Eröffnung (Sokolski)', moves: 'b4' },
  { eco: 'A00', name: 'Ungarische Eröffnung (Benko)', moves: 'g3' },
  { eco: 'A00', name: 'Van ’t Kruijs / Unregelmäßig', moves: 'e3' },
  { eco: 'A00', name: 'Dunst-Eröffnung', moves: 'Nc3' },
];

const SORTED_ECO = [...ECO_ENTRIES]
  .map((entry) => ({
    ...entry,
    tokens: entry.moves.split(/\s+/).filter(Boolean),
  }))
  .sort((a, b) => b.tokens.length - a.tokens.length);

/**
 * Find the deepest matching opening entry from the local database using SAN move tokens.
 */
export function lookupOpeningByMoves(sanMoves: string[]): { eco: string; name: string } | null {
  if (sanMoves.length === 0) return null;
  for (const entry of SORTED_ECO) {
    if (entry.tokens.length > sanMoves.length) continue;
    let match = true;
    for (let i = 0; i < entry.tokens.length; i++) {
      if (sanMoves[i] !== entry.tokens[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      return { eco: entry.eco, name: entry.name };
    }
  }
  return null;
}

/**
 * Convert a Chess.com ECOUrl slug into a clean, readable opening name without inventing data.
 * Example: https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation -> "Sicilian Defense Najdorf Variation"
 */
export function parseEcoUrlName(ecoUrl?: string): string | null {
  if (!ecoUrl) return null;
  try {
    const url = new URL(ecoUrl);
    const parts = url.pathname.split('/').filter(Boolean);
    const slug = parts[parts.length - 1];
    if (!slug) return null;
    const cleaned = decodeURIComponent(slug)
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}
