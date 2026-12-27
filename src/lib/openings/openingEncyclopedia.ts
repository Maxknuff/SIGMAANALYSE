export interface OpeningEncyclopediaEntry {
  id: string;
  title: string;
  ecoPrefixes: string[];
  keywords: string[];
  movesSan: string[];
  whatIsIt: string;
  goals: string[];
  howToPlay: string[];
  commonMistakes: string[];
  variants: Array<{ name: string; moves: string; idea: string }>;
}

/**
 * Built-in German opening encyclopedia covering the major chess opening families.
 * Never fabricates historical statistics; always paired with the user's own real imported games.
 */
export const OPENING_ENCYCLOPEDIA: OpeningEncyclopediaEntry[] = [
  {
    id: 'italian',
    title: 'Italienische Partie',
    ecoPrefixes: ['C50', 'C51', 'C52', 'C53', 'C54', 'C55', 'C56', 'C57', 'C58', 'C59'],
    keywords: ['italien', 'italian', 'giuoco', 'evans', 'fried liver', 'two knights', 'zweispringer'],
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'],
    whatIsIt:
      'Eine der ältesten und klassischsten Schacheröffnungen. Weiß entwickelt den Königsläufer schnell auf das aktive Feld c4, zielt auf den empfindlichen Bauern f7 und bereitet die kurze Rochade vor.',
    goals: [
      'Schnelle Figurenentwicklung und sichere Rochade.',
      'Kontrolle über das Zentrum durch die Vorbereitung von c3 und d4.',
      'Druck gegen f7, den anfangs nur vom König gedeckten Bauern.',
    ],
    howToPlay: [
      'Im Giuoco Piano (3...Bc5) baut Weiß oft langsam mit c3, d3, O-O, Re1 und Nbd2 auf und stößt später im Zentrum mit d4 vor.',
      'Mit dem Damenläufer und Springern werden natürliche Felder angesteuert (Nf3, Nbd2-f1-g3).',
      'Gegen 3...Nf6 (Zweispringerspiel) entscheidet Weiß zwischen ruhigem d3/c3 oder dem scharfen 4.Ng5.',
    ],
    commonMistakes: [
      'Zu frühes, unvorbereitetes Vorstoßen mit d4 ohne ausreichende Deckung von e4.',
      'Die Warnung vor taktischen Schlägen auf f7/d4 ignorieren (z. B. Läufer-Opfer oder Gabeln auf e4/c2).',
      'Unnötige Randbauernzüge (h3/a3) ohne konkreten Plan vor der eigenen Entwicklung.',
    ],
    variants: [
      { name: 'Giuoco Piano / Pianissimo', moves: '3...Bc5 4.c3 / 4.d3', idea: 'Strategisches Manövrieren mit langsamem Zentrumsvorstoß d4.' },
      { name: 'Zweispringerspiel', moves: '3...Nf6', idea: 'Aktives Gegenspiel von Schwarz gegen e4; erlaubt scharfe Varianten wie 4.Ng5.' },
      { name: 'Evans-Gambit', moves: '3...Bc5 4.b4', idea: 'Bauernopfer für raschen Entwicklungsvorsprung und starkes Zentrum.' },
    ],
  },
  {
    id: 'ruy-lopez',
    title: 'Spanische Partie (Ruy Lopez)',
    ecoPrefixes: ['C6', 'C7', 'C8', 'C9'],
    keywords: ['spanisch', 'ruy lopez', 'morphy', 'berlin', 'exchange spanish'],
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
    whatIsIt:
      'Eine tiefgründige, bis auf Großmeisterniveau extrem beliebte Eröffnung. Weiß setzt den Springer c6 — den Hauptverteidiger von e5 — indirekt unter Druck und strebt langfristigen positionellen Vorteil an.',
    goals: [
      'Langfristige Kontrolle des Zentrums (e4, vorbereitetes c3 + d4).',
      'Indirekter Druck auf den schwarzen e5-Bauern.',
      'Harmonische Entwicklung aller Figuren mit starker Königsstellung.',
    ],
    howToPlay: [
      'Auf 3...a6 zieht Weiß meist Ba4 zurück; das sofortige Schlagen Bxc6 führt zur Abtauschvariante mit Bauernstruktur-Kampf.',
      'Klassischer Plan: O-O, Re1, c3, d4 und den Damenspringer über d2-f1-g3 auf den Königsflügel umgruppieren.',
      'Schwarz sucht Gegenspiel mit ...b5, ...Nf6, ...Be7/Bc5 und Druck gegen e4.',
    ],
    commonMistakes: [
      'Zu glauben, 4.Bxc6 Nxe4 gewinne direkt einen Bauern (nach 4...dxc6 5.Nxe5? folgt 5...Qd4!).',
      'Den e4-Bauern ungedeckt stehen lassen, wenn das Zentrum sich öffnet.',
      'Passive Verteidigung ohne aktiven Plan am Damenflügel oder im Zentrum.',
    ],
    variants: [
      { name: 'Morphy-Verteidigung', moves: '3...a6 4.Ba4', idea: 'Hauptvariante; Schwarz fragt sofort den Läufer ab.' },
      { name: 'Berliner Verteidigung', moves: '3...Nf6', idea: 'Extrem solide, oft zum frühen Damentausch und Endspiel führend.' },
      { name: 'Abtauschvariante', moves: '3...a6 4.Bxc6 dxc6', idea: 'Weiß tauscht das Läuferpaar gegen die bessere Bauernstruktur.' },
    ],
  },
  {
    id: 'scotch',
    title: 'Schottische Partie',
    ecoPrefixes: ['C44', 'C45'],
    keywords: ['schottisch', 'scotch'],
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'],
    whatIsIt:
      'Eine direkte und aktive Eröffnung: Weiß öffnet das Zentrum bereits im dritten Zug, um sofort Raum und aktives Figurenspiel zu gewinnen.',
    goals: [
      'Frühe Zentralisierung und Öffnung von Linien für Läufer und Dame.',
      'Vermeidung langer, langsamer Manöver wie in der Spanischen Partie.',
      'Druck auf die schwarze Stellung durch schnelles Figurenspiel.',
    ],
    howToPlay: [
      'Nach 3...exd4 4.Nxd4 wählt Schwarz meist 4...Nf6 oder 4...Bc5.',
      'Weiß sichert den Raumvorteil häufig mit Nxc6 + e5 oder Be3 + c3.',
      'Taktische Aufmerksamkeit im Zentrum und auf den offenen Diagonalen ist zentral.',
    ],
    commonMistakes: [
      'Ohne Deckung den Springer d4 preisgeben oder den e5-Vorstoß unvorbereitet spielen.',
      'Die Entwicklung der Leichtfiguren zugunsten früher Damenzüge vernachlässigen.',
    ],
    variants: [
      { name: 'Hauptvariante mit ...Bc5', moves: '4...Bc5', idea: 'Schneller Druck auf d4; Weiß spielt meist 5.Be3 oder 5.Nb3.' },
      { name: 'Schmidt-Variante', moves: '4...Nf6 5.Nxc6 bxc6 6.e5', idea: 'Scharfes Zentrumsspiel, Schwarz greift e5 mit ...Qe7 an.' },
    ],
  },
  {
    id: 'petrov',
    title: 'Russische Verteidigung (Petroff)',
    ecoPrefixes: ['C42', 'C43'],
    keywords: ['russisch', 'petrov', 'petroff'],
    movesSan: ['e4', 'e5', 'Nf3', 'Nf6'],
    whatIsIt:
      'Eine sehr solide, symmetrische Antwort von Schwarz auf 1.e4 e5 2.Nf3. Statt den e5-Bauern zu verteidigen, greift Schwarz sofort den weißen e4-Bauern an.',
    goals: [
      'Ausgleich durch symmetrische Struktur und aktive Gegendrohungen.',
      'Vermeidung typischer weißer Angriffe aus Italienisch oder Spanisch.',
    ],
    howToPlay: [
      'Nach 3.Nxe5 muss Schwarz 3...d6 spielen — nicht sofort 3...Nxe4!.',
      'Danach folgen typischerweise 4.Nf3 Nxe4 5.d4 d5 mit ausgeglichenem Zentrum.',
    ],
    commonMistakes: [
      'Auf 3.Nxe5 sofort 3...Nxe4?? zu spielen: nach 4.Qe2 verliert Schwarz einen Bauern oder mehr.',
      'Unachtsamkeit auf der offenen e-Linie vor der Rochade.',
    ],
    variants: [
      { name: 'Klassisch (3.Nxe5)', moves: '3.Nxe5 d6 4.Nf3 Nxe4', idea: 'Hauptvariante mit sicherem Gegenspiel.' },
      { name: 'Moderne Variante (3.d4)', moves: '3.d4 Nxe4 4.Bd3 d5', idea: 'Weiß spielt auf schnellen Angriff.' },
    ],
  },
  {
    id: 'philidor',
    title: 'Philidor-Verteidigung',
    ecoPrefixes: ['C41'],
    keywords: ['philidor'],
    movesSan: ['e4', 'e5', 'Nf3', 'd6'],
    whatIsIt:
      'Eine kompakte, defensive Eröffnung, bei der Schwarz den Bauern e5 mit d6 absichert. Sie ist solide, gibt Weiß aber zunächst etwas mehr Raum.',
    goals: ['Stabile Bauernkette ohne frühe Schwächen.', 'Vorbereitung von ...Nd7, ...Nf6 und Gegenspiel über ...c6 oder ...exd4.'],
    howToPlay: [
      'Weiß nutzt den Raumvorteil mit 3.d4, entwickelt aktiv (Nc3, Bc4/Be2, O-O) und öffnet bei Gelegenheit das Zentrum.',
      'Schwarz sollte seinen Königsläufer nicht dauerhaft einsperren und rechtzeitig die Rochade vorbereiten.',
    ],
    commonMistakes: [
      'Zu passiv bleiben, bis Weiß alle Figuren ideal aufgestellt hat.',
      'Den eigenen König auf der offenen d- oder e-Linie gefährden.',
    ],
    variants: [
      { name: 'Hanham-Aufbau', moves: '3.d4 Nd7 4.Bc4 c6', idea: 'Feste Stellung mit Fokus auf späteren Konter.' },
      { name: 'Abtausch im Zentrum', moves: '3.d4 exd4 4.Nxd4 Nf6', idea: 'Öffnet die Stellung für freieres Figurenspiel.' },
    ],
  },
  {
    id: 'sicilian',
    title: 'Sizilianische Verteidigung',
    ecoPrefixes: ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9'],
    keywords: ['sizilian', 'sicilian', 'najdorf', 'dragon', 'drachen', 'alapin', 'rossolimo', 'taimanov', 'kan', 'closed sicilian', 'scheveningen'],
    movesSan: ['e4', 'c5'],
    whatIsIt:
      'Die beliebteste und kampfstärkste Antwort von Schwarz auf 1.e4. Mit c5 verhindert Schwarz eine symmetrische Stellung, kämpft asymmetrisch um das Zentrumsfeld d4 und erzeugt dynamische Gewinnchancen für beide Seiten.',
    goals: [
      'Schwarz: Ungleichgewicht schaffen, halb-offene c-Linie nutzen, nach d4 cxd4 einen zentralen Bauernmehrheitsvorteil behalten.',
      'Weiß: Schneller Entwicklungsvorsprung, Raumkontrolle und häufig direkter Königsangriff.',
    ],
    howToPlay: [
      'Im Offenen Sizilianer (2.Nf3 + 3.d4 cxd4 4.Nxd4) kämpft Weiß mit aktiver Entwicklung (Nc3, Be3, f3, Qd2, O-O-O), während Schwarz über die c-Linie und ...d5/...e5 kontert.',
      'Gegen den Geschlossenen Sizilianer (2.Nc3) oder die Alapin-Variante (2.c3) passt Schwarz den Aufbau flexibel an.',
    ],
    commonMistakes: [
      'Schwarz vergisst die Entwicklung und verliert Zeit durch unnötige Bauernzüge am Damenflügel.',
      'Weiß greift zu hastig an, ohne sein eigenes Zentrum und den König abzusichern.',
      'Taktische Opfer auf d5, e6 oder f5 werden übersehen.',
    ],
    variants: [
      { name: 'Najdorf-Variante', moves: '2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6', idea: 'Hochdynamisch, extrem flexibel und vielseitig.' },
      { name: 'Drachen-Variante', moves: '2.Nf3 d6 ... 5.Nc3 g6', idea: 'Fianchetto-Läufer zielt auf die lange Diagonale; scharfe entgegengesetzte Rochaden.' },
      { name: 'Alapin-Variante', moves: '2.c3', idea: 'Anti-Sizilianer: Weiß strebt sofort ein klassisches Zentrum mit d4 an.' },
      { name: 'Rossolimo / Moskauer', moves: '2.Nf3 Nc6/d6 3.Bb5', idea: 'Positionelle Alternativen ohne frühe Öffnung im Zentrum.' },
    ],
  },
  {
    id: 'french',
    title: 'Französische Verteidigung',
    ecoPrefixes: ['C0', 'C1'],
    keywords: ['französ', 'french', 'winawer', 'tarrasch', 'advance'],
    movesSan: ['e4', 'e6', 'd4', 'd5'],
    whatIsIt:
      'Eine strategisch reiche Verteidigung gegen 1.e4. Schwarz baut eine feste Bauernkette (e6–d5) auf, kämpft gegen das weiße Zentrum und greift es planmäßig mit ...c5 an.',
    goals: [
      'Weiß: Raumvorteil sichern und Angriffsmöglichkeiten am Königsflügel aufbauen.',
      'Schwarz: Das weiße Zentrum (insbesondere den Bauern d4/e5) systematisch untergraben.',
    ],
    howToPlay: [
      'Der typische schwarze Hebel ist ...c5 (oft kombiniert mit ...Nc6, ...Qb6 und Druck auf d4).',
      'Weiß versucht, d4 stabil zu halten und die Raumüberlegenheit auf dem Königsflügel in Angriff zu verwandeln.',
      'Ein Dauerthema ist der oft eingesperrte weißfeldrige Läufer c8 von Schwarz — ihn über b7 oder Tausch zu aktivieren ist wichtig.',
    ],
    commonMistakes: [
      'Schwarz spielt ...c5 zu spät und wird am Königsflügel überrannt.',
      'Weiß verliert den Überblick über die Verteidigung des d4-Bauern.',
      'Schwächung der dunklen Felder nach unvorsichtigem Abtausch.',
    ],
    variants: [
      { name: 'Vorstoßvariante', moves: '3.e5', idea: 'Geschlossenes Zentrum; sofortiger Kampf um d4 mit 3...c5.' },
      { name: 'Winawer-Variante', moves: '3.Nc3 Bb4', idea: 'Extrem scharf und asymmetrisch mit Fesselung auf c3.' },
      { name: 'Tarrasch-Variante', moves: '3.Nd2', idea: 'Flexibel; vermeidet die Fesselung auf c3.' },
      { name: 'Abtauschvariante', moves: '3.exd5 exd5', idea: 'Symmetrisch und ruhig mit Fokus auf präzises Figurenspiel.' },
    ],
  },
  {
    id: 'caro-kann',
    title: 'Caro-Kann-Verteidigung',
    ecoPrefixes: ['B10', 'B11', 'B12', 'B13', 'B14', 'B15', 'B16', 'B17', 'B18', 'B19'],
    keywords: ['caro-kann', 'caro kann'],
    movesSan: ['e4', 'c6', 'd4', 'd5'],
    whatIsIt:
      'Eine besonders zuverlässige und logische Eröffnung für Schwarz. Im Gegensatz zur Französischen Verteidigung bleibt der weißfeldrige Läufer c8 frei und kann aktiv nach f5 oder g4 entwickelt werden.',
    goals: [
      'Stabile Bauernstruktur mit erstklassigem Endspielpotenzial.',
      'Aktive Entwicklung des c8-Läufers, bevor e6 gespielt wird.',
    ],
    howToPlay: [
      'Nach 3.Nc3 dxe4 4.Nxe4 entwickelt Schwarz mit ...Bf5 (Klassisch) oder ...Nd7/...Nf6.',
      'Gegen die Vorstoßvariante (3.e5) folgt typischerweise 3...Bf5, gefolgt von ...e6 und ...c5.',
      'Weiß sucht Raumvorteil, schnelles Spiel gegen f7/e6 oder Aktivität am Königsflügel.',
    ],
    commonMistakes: [
      'Die Entwicklung des Läufers auf f5 vergessen und ihn durch e6 selbst einsperren.',
      'Den Vorstoß ...c5 gegen das weiße Zentrum aufgeben.',
      'Taktische Fallen auf h7 oder e6 bei vorzeitiger Schwächung ignorieren.',
    ],
    variants: [
      { name: 'Vorstoßvariante', moves: '3.e5 Bf5', idea: 'Raumgewinn für Weiß, aktives Figurenspiel für Schwarz.' },
      { name: 'Klassische Variante', moves: '3.Nc3 dxe4 4.Nxe4 Bf5', idea: 'Solide Hauptvariante mit klarer Struktur.' },
      { name: 'Abtauschvariante', moves: '3.exd5 cxd5', idea: 'Ruhige Struktur mit offenen Möglichkeiten.' },
    ],
  },
  {
    id: 'scandinavian',
    title: 'Skandinavische Verteidigung',
    ecoPrefixes: ['B01'],
    keywords: ['skandinav', 'scandinavian'],
    movesSan: ['e4', 'd5'],
    whatIsIt:
      'Eine direkte Eröffnung, bei der Schwarz den weißen e4-Bauern im ersten Zug herausfordert. Einfach zu lernen und klar strukturiert.',
    goals: ['Sofortige Klärung im Zentrum.', 'Einfache, leicht verständliche Figurenaufstellung (oft ...Bf5/...c6/...e6).'],
    howToPlay: [
      'Nach 2.exd5 Qxd5 3.Nc3 zieht Schwarz die Dame meist sicher nach a5, d6 oder d8 zurück.',
      'Alternativ bietet 2...Nf6 (Moderne Skandinavische) schnelles Figurenspiel.',
    ],
    commonMistakes: [
      'Zu viele Züge mit der Dame in der Eröffnung verlieren, während Weiß Tempo gewinnt.',
      'Die c7–g3-Fesselungen oder Angriffe gegen f7 nachlässig behandeln.',
    ],
    variants: [
      { name: 'Hauptlinie (...Qa5)', moves: '2.exd5 Qxd5 3.Nc3 Qa5', idea: 'Fester Aufbau mit sicherer Damenstellung.' },
      { name: 'Modern (2...Nf6)', moves: '2.exd5 Nf6', idea: 'Strebt schnelle Entwicklung statt frühem Damenzug an.' },
    ],
  },
  {
    id: 'queens-gambit',
    title: 'Damengambit',
    ecoPrefixes: ['D06', 'D07', 'D08', 'D09', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6'],
    keywords: ['damengambit', "queen's gambit", 'queens gambit', 'slaw', 'slav', 'halbslaw', 'semi-slav', 'tarrasch', 'abgelehnt', 'angenommen'],
    movesSan: ['d4', 'd5', 'c4'],
    whatIsIt:
      'Der Klassiker unter den geschlossenen Eröffnungen. Weiß bietet scheinbar den c4-Bauern an, um den schwarzen d5-Bauern abzulenken und das Zentrum mit e4 zu dominieren.',
    goals: [
      'Weiß: Raum- und Entwicklungsvorteil im Zentrum, Druck auf die c-Linie.',
      'Schwarz: Den zentralen Stützpunkt d5 halten oder mit ...c5/...e5 befreiendes Gegenspiel erzielen.',
    ],
    howToPlay: [
      'Lehnt Schwarz ab (2...e6 oder 2...c6), entstehen sehr stabile strategische Mittelspiele.',
      'Wichtig sind der Kampf um die c-Linie, der Minoritätsangriff (b4–b5) oder der zentrale Hebel e4.',
    ],
    commonMistakes: [
      'Versucht Schwarz den c4-Bauern mit ...b5? zu erzwingen, gerät der Damenflügel oft schnell unter taktischen Druck.',
      'Ohne Plan passiv abwarten statt rechtzeitig ...c5 oder ...e5 vorzubereiten.',
    ],
    variants: [
      { name: 'Abgelehntes Damengambit (QGD)', moves: '2...e6', idea: 'Zeitlos solide Verteidigung.' },
      { name: 'Slawische Verteidigung', moves: '2...c6', idea: 'Hält den c8-Läufer flexibel offen.' },
      { name: 'Angenommenes Damengambit (QGA)', moves: '2...dxc4', idea: 'Schwarz gibt vorübergehend das Zentrum für schnelles Figurenspiel auf.' },
      { name: 'Halbslawisch', moves: '2...c6 3.Nf3 Nf6 4.Nc3 e6', idea: 'Sehr scharfer und solider Aufbau zugleich.' },
    ],
  },
  {
    id: 'london',
    title: 'Londoner System',
    ecoPrefixes: ['D00', 'D01', 'D02'],
    keywords: ['london', 'jobava'],
    movesSan: ['d4', 'd5', 'Bf4'],
    whatIsIt:
      'Ein systematisches, sehr zuverlässiges Eröffnungskonzept für Weiß. Der Damenläufer wird früh nach f4 entwickelt, bevor e3 die Bauernkette d4–e3–c3 schließt.',
    goals: ['Einfache, fehlerresistente Entwicklung gegen fast jeden schwarzen Aufbau.', 'Starke Kontrolle über das Feld e5 (oft Springer-Vorposten).'],
    howToPlay: [
      'Typisches Grundmuster: d4, Bf4, e3, Nf3, c3, Bd3, Nbd2 und erst flexibel rochieren.',
      'Schwarz kontert am besten aktiv mit ...c5, ...Nc6 und Druck auf b2 (häufig ...Qb6).',
    ],
    commonMistakes: [
      'Das System blind „im Autopilot“ spielen, obwohl Schwarz konkret b2 oder d4 angreift.',
      'Nach ...Qb6 die Verteidigung des b2-Bauern ignorieren.',
    ],
    variants: [
      { name: 'Klassisches London', moves: '1.d4 d5 2.Bf4 Nf6 3.e3 c5 4.c3', idea: 'Stabile Pyramide mit starkem e5-Feld.' },
      { name: 'Jobava-London', moves: '1.d4 d5 2.Nc3 Nf6 3.Bf4', idea: 'Deutlich schärfer mit Druck gegen c7.' },
    ],
  },
  {
    id: 'kings-indian',
    title: 'Königsindische Verteidigung',
    ecoPrefixes: ['E6', 'E7', 'E8', 'E9'],
    keywords: ['königsind', "king's indian", 'kings indian'],
    movesSan: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'],
    whatIsIt:
      'Eine hypermoderne, kampfbetonte Eröffnung für Schwarz. Schwarz überlässt Weiß zunächst das Zentrum, fianchettiert den Königsläufer nach g7 und schlägt später dynamisch mit ...e5 oder ...c5 zurück.',
    goals: [
      'Weiß: Großes Zentrum aufbauen und am Damenflügel durchbrechen.',
      'Schwarz: Gegenspiel mit Königsangriff (...f5, ...f4, ...g5).',
    ],
    howToPlay: [
      'Im geschlossenen Zentrum entsteht oft ein Wettlauf auf entgegengesetzten Flügeln.',
      'Schwarz greift am Königsflügel an, während Weiß am Damenflügel über die c-Linie vorstößt.',
    ],
    commonMistakes: [
      'Zu langsam spielen — im Königsindisch entscheidet Tempo oft über den Ausgang.',
      'Taktische Durchbrüche im Zentrum übersehen.',
    ],
    variants: [
      { name: 'Klassisch', moves: '4.e4 d6 5.Nf3 O-O 6.Be2 e5', idea: 'Typischer Zweiflügelkampf.' },
      { name: 'Sämisch-System', moves: '4.e4 d6 5.f3', idea: 'Weiß sichert e4 fest ab und plant eigenen Königsangriff.' },
    ],
  },
  {
    id: 'nimzo-indian',
    title: 'Nimzo-Indische Verteidigung',
    ecoPrefixes: ['E2', 'E3', 'E4', 'E5'],
    keywords: ['nimzo'],
    movesSan: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'],
    whatIsIt:
      'Eine der strategisch besten Verteidigungen gegen 1.d4. Durch die Fesselung des Springers c3 verhindert Schwarz zunächst e4 und kämpft flexibel um die zentralen Felder.',
    goals: ['Kontrolle über e4.', 'Option, den Läufer gegen den Springer zu tauschen und die weiße Bauernstruktur zu schwächen.'],
    howToPlay: [
      'Schwarz richtet den Bauernaufbau flexibel nach dem weißen Zug aus (...c5, ...d5 oder ...b6).',
      'Weiß nutzt oft das Läuferpaar und dynamische Zentrumsvorstöße.',
    ],
    commonMistakes: ['Den Läufer zu hastig ohne positionelle Rechtfertigung abgeben oder das eigene Zentrum vernachlässigen.'],
    variants: [
      { name: 'Rubinstein-System', moves: '4.e3', idea: 'Solide, flexible Hauptvariante.' },
      { name: 'Klassisch (4.Qc2)', moves: '4.Qc2', idea: 'Verhindert Doppelbauern auf c3.' },
    ],
  },
  {
    id: 'grunfeld',
    title: 'Grünfeld-Indische Verteidigung',
    ecoPrefixes: ['D7', 'D8', 'D9'],
    keywords: ['grünfeld', 'grunfeld'],
    movesSan: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'],
    whatIsIt:
      'Eine scharfe, hypermoderne Verteidigung: Schwarz lässt Weiß bewusst ein großes Bauernzentrum errichten, um es sofort mit Figuren, g7-Läufer und ...c5 anzugreifen.',
    goals: ['Dynamischer Druck auf das weiße Zentrum (insbesondere d4).'],
    howToPlay: ['Nach 4.cxd5 Nxd5 5.e4 Nxc3 6.bxc3 Bg7 übt Schwarz sofort maximalen Druck auf d4 und c3 aus.'],
    commonMistakes: ['Passives Zurückziehen — im Grünfeld ist aktives Gegenspiel gegen das Zentrum Pflicht.'],
    variants: [
      { name: 'Abtauschvariante', moves: '4.cxd5 Nxd5 5.e4 Nxc3 6.bxc3 Bg7', idea: 'Der klassische Streit zwischen Zentrum und Druck.' },
    ],
  },
  {
    id: 'english',
    title: 'Englische Eröffnung',
    ecoPrefixes: ['A1', 'A2', 'A3'],
    keywords: ['englisch', 'english'],
    movesSan: ['c4'],
    whatIsIt:
      'Eine flexible Flankeneröffnung. Mit c4 kontrolliert Weiß das wichtige Feld d5 von der Seite und behält viele Zugumstellungen in klassische oder indische Strukturen offen.',
    goals: ['Flexible Kontrolle über d5 und lange strategische Partien ohne frühe Festlegung.'],
    howToPlay: [
      'Häufig kombiniert Weiß c4 mit g3, Bg2 und Nc3 (starker Druck entlang der langen Diagonalen).',
      'Schwarz antwortet oft mit 1...e5 (umgekehrtes Sizilianisch) oder 1...c5 (symmetrisch).',
    ],
    commonMistakes: ['Zu viele Zugumstellungen eingehen, ohne die daraus entstehende Bauernstruktur zu beachten.'],
    variants: [
      { name: 'Umgekehrtes Sizilianisch', moves: '1...e5', idea: 'Dynamischer Kampf mit einem Mehrtempo für Weiß.' },
      { name: 'Symmetrisch', moves: '1...c5', idea: 'Fein abgestimmtes Positionsspiel.' },
    ],
  },
  {
    id: 'reti',
    title: 'Réti- / Zukertort-Eröffnung',
    ecoPrefixes: ['A04', 'A05', 'A06', 'A07', 'A08', 'A09'],
    keywords: ['réti', 'reti', 'zukertort', "king's indian attack", 'königsindischer angriff'],
    movesSan: ['Nf3'],
    whatIsIt:
      'Eine flexible Flanken- und Hypermoderneröffnung. Weiß entwickelt zuerst den Königsspringer, hält die eigenen Zentralbauern zurück und kontrolliert das Zentrum aus der Ferne.',
    goals: ['Maximale Flexibilität mit Übergängen in Damengambit, Englisch oder Katalanisch.'],
    howToPlay: ['Oft kombiniert mit g3, Bg2, O-O und späterem c4 oder d4.'],
    commonMistakes: ['Dem Gegner zu viel kampflosen Raum im Zentrum lassen, ohne Gegenhebel vorzubereiten.'],
    variants: [
      { name: 'Réti-Gambit / Hauptlinie', moves: '1...d5 2.c4', idea: 'Direkter Druck auf d5.' },
      { name: 'Königsindischer Angriff', moves: '1...d5 2.g3', idea: 'Systematischer Fianchetto-Aufbau.' },
    ],
  },
  {
    id: 'vienna',
    title: 'Wiener Partie',
    ecoPrefixes: ['C25', 'C26', 'C27', 'C28', 'C29'],
    keywords: ['wiener', 'vienna'],
    movesSan: ['e4', 'e5', 'Nc3'],
    whatIsIt:
      'Eine aktive, oft unterschätzte Eröffnung. Weiß entwickelt den Damenspringer zuerst, deckt e4 und hält die Option für ein starkes f4 (Wiener Gambit) offen.',
    goals: ['Flexible Kontrolle über das Zentrum und überraschende Angriffsoptionen am Königsflügel.'],
    howToPlay: ['Auf 2...Nf6 folgt oft 3.f4 (Wiener Gambit) oder das ruhige 3.Bc4.'],
    commonMistakes: ['Nach 2...Nf6 3.f4 exf4?? spielen statt des richtigen Gegenschlags 3...d5!.'],
    variants: [
      { name: 'Wiener Gambit', moves: '2...Nf6 3.f4', idea: 'Öffnet die f-Linie für starken Königsangriff.' },
    ],
  },
  {
    id: 'dutch',
    title: 'Holländische Verteidigung',
    ecoPrefixes: ['A8', 'A9'],
    keywords: ['holländ', 'dutch', 'leningrad', 'stonewall'],
    movesSan: ['d4', 'f5'],
    whatIsIt:
      'Eine kämpferische Antwort auf 1.d4, bei der Schwarz sofort das Feld e4 kontrolliert und asymmetrisches Spiel anstrebt.',
    goals: ['Kontrolle über e4 und Angriffspotenzial am Königsflügel.'],
    howToPlay: ['Je nach Geschmack klassisch (...e6, ...Be7), Stonewall (...d5, ...e6, ...c6) oder Leningrad (...g6, ...Bg7).'],
    commonMistakes: ['Die durch f5 geschwächte Diagonale h5–e8 rund um den eigenen König vernachlässigen.'],
    variants: [
      { name: 'Stonewall', moves: 'f5, e6, d5, c6', idea: 'Starkes Zentrum auf Kosten der hellen Felder.' },
      { name: 'Leningrad', moves: 'f5, g6, Bg7, d6', idea: 'Dynamisch wie ein aggressives Königsindisch.' },
    ],
  },
  {
    id: 'modern-pirc',
    title: 'Pirc- / Moderne Verteidigung',
    ecoPrefixes: ['B06', 'B07', 'B08', 'B09'],
    keywords: ['pirc', 'modern'],
    movesSan: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'],
    whatIsIt:
      'Eine hypermoderne Verteidigung, bei der Schwarz das Zentrum bewusst freigibt, den Läufer nach g7 fianchettiert und später flexibel mit ...e5 oder ...c5 kontert.',
    goals: ['Ungleichgewicht schaffen und den weißen Raumvorteil dynamisch untergraben.'],
    howToPlay: ['Weiß baut meist stark mit f4 oder Be3/Qd2 auf; Schwarz muss rechtzeitig im Zentrum gegenhalten.'],
    commonMistakes: ['Zu passiv bleiben, bis Weiß mit e5 oder f5 direkt durchbricht.'],
    variants: [
      { name: 'Österreichischer Angriff', moves: '4.f4', idea: 'Scharfer weißer Angriffsversuch.' },
    ],
  },
  {
    id: 'alekhine',
    title: 'Aljechin-Verteidigung',
    ecoPrefixes: ['B02', 'B03', 'B04', 'B05'],
    keywords: ['aljechin', 'alekhine'],
    movesSan: ['e4', 'Nf6'],
    whatIsIt:
      'Eine provozierende Eröffnung: Schwarz lockt die weißen Zentralbauern nach vorne, um sie später als überdehntes Ziel anzugreifen.',
    goals: ['Weiß zu überdehntem Raumgewinn verleiten und das Zentrum später stürmen.'],
    howToPlay: ['Nach 2.e5 Nd5 3.d4 d6 kämpft Schwarz sofort gegen e5 und d4.'],
    commonMistakes: ['Die weißen Bauern unbedrängt lassen, sodass der Raumvorteil erdrückend wird.'],
    variants: [
      { name: 'Vierbauernangriff', moves: '2.e5 Nd5 3.d4 d6 4.c4 Nb6 5.f4', idea: 'Extrem scharfer Schlagabtausch.' },
    ],
  },
  {
    id: 'kings-gambit',
    title: 'Königsgambit',
    ecoPrefixes: ['C3'],
    keywords: ['königsgambit', "king's gambit", 'kings gambit'],
    movesSan: ['e4', 'e5', 'f4'],
    whatIsIt:
      'Eine romantische, äußerst taktische Eröffnung: Weiß opfert sofort einen Flügelbauern, um den e5-Bauern abzulenken und die f-Linie für einen Königsangriff zu öffnen.',
    goals: ['Schnelle Öffnung von Linien und direkter Angriff auf f7.'],
    howToPlay: ['Schnelle Entwicklung (Nf3, Bc4, O-O) steht über Material.'],
    commonMistakes: ['Durch f4 entsteht eine dauerhaft offene Diagonale gegen den eigenen König (z. B. ...Qh4+).'],
    variants: [
      { name: 'Angenommenes Königsgambit', moves: '2...exf4 3.Nf3', idea: 'Scharfes taktischen Kampfspiel.' },
      { name: 'Falkbeer-Gegengambit', moves: '2...d5', idea: 'Aktiver Gegenschlag im Zentrum.' },
    ],
  },
];

/**
 * Match an opening name + ECO code to the richest matching German encyclopedia entry.
 * Returns null if no verified entry exists (never fabricates fake explanations!).
 */
export function findEncyclopediaEntry(eco: string, openingName: string): OpeningEncyclopediaEntry | null {
  const cleanEco = (eco ?? '').trim().toUpperCase();
  const cleanName = (openingName ?? '').trim().toLowerCase();

  // 1. Exact keyword match first (handles sub-variations accurately)
  for (const entry of OPENING_ENCYCLOPEDIA) {
    if (entry.keywords.some((kw) => cleanName.includes(kw))) {
      return entry;
    }
  }

  // 2. ECO prefix match
  if (cleanEco && cleanEco !== '—') {
    const sorted = [...OPENING_ENCYCLOPEDIA].sort(
      (a, b) => Math.max(...b.ecoPrefixes.map((p) => p.length)) - Math.max(...a.ecoPrefixes.map((p) => p.length))
    );
    for (const entry of sorted) {
      if (entry.ecoPrefixes.some((prefix) => cleanEco.startsWith(prefix))) {
        return entry;
      }
    }
  }

  return null;
}
