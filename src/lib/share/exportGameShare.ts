import { Chess } from 'chess.js';
import type { EngineScore, ShareOptions, StoredAnalysis, StoredGame } from '@/types/chess';
import { formatScore, scoreToChartValue } from '@/lib/chess/evalMath';
import { parsePgnMoves } from '@/lib/chess/pgnParser';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function evalToPgnTag(score: EngineScore): string {
  if (score.type === 'mate') {
    return `[%eval #${score.value}]`;
  }
  return `[%eval ${(score.value / 100).toFixed(2)}]`;
}

/**
 * Generates standardized PGN with `[%eval ...]` / `[%clk ...]` annotations
 * and comments for Brilliant moves, mistakes & blunders.
 * Strictly exports ONLY this single game.
 */
export function buildAnnotatedPgn(game: StoredGame, analysis: StoredAnalysis | null): string {
  const headers: string[] = [
    `[Event "SIGMA-ANALYSE Export"]`,
    `[Date "${game.dateIso.slice(0, 10).replace(/-/g, '.')}"]`,
    `[White "${game.whiteName}"]`,
    `[Black "${game.blackName}"]`,
    `[Result "${game.pgnResult}"]`,
  ];
  if (game.whiteRating) headers.push(`[WhiteElo "${game.whiteRating}"]`);
  if (game.blackRating) headers.push(`[BlackElo "${game.blackRating}"]`);
  if (game.eco && game.eco !== '—') headers.push(`[ECO "${game.eco}"]`);
  if (game.openingName) headers.push(`[Opening "${game.openingName}"]`);
  if (analysis) {
    headers.push(`[Annotator "${analysis.engineVersion} via SIGMA-ANALYSE"]`);
  }

  const parsed = parsePgnMoves(game.pgn);
  if (parsed.error || parsed.moves.length === 0) {
    return `${headers.join('\n')}\n\n${game.pgnResult}\n`;
  }

  const tokens: string[] = [];
  for (let i = 0; i < parsed.moves.length; i++) {
    const m = parsed.moves[i];
    const an = analysis?.moves.find((x) => x.ply === m.ply);
    if (m.color === 'white') {
      tokens.push(`${m.moveNumber}.`);
    }
    tokens.push(m.san);

    const comments: string[] = [];
    if (an) {
      comments.push(evalToPgnTag(an.evalAfter));
      if (an.classification === 'brilliant') {
        comments.push(`Brilliant: ${an.brilliantReason ?? 'Taktisch gerechtfertigtes Opfer'}`);
      } else if (an.classification === 'blunder') {
        comments.push(`Blunder${an.bestMoveSan ? ` (besser: ${an.bestMoveSan})` : ''}`);
      } else if (an.classification === 'mistake') {
        comments.push(`Fehler${an.bestMoveSan ? ` (besser: ${an.bestMoveSan})` : ''}`);
      } else if (an.classification === 'inaccuracy') {
        comments.push(`Ungenauigkeit${an.bestMoveSan ? ` (besser: ${an.bestMoveSan})` : ''}`);
      }
    } else if (m.evalTagWhite) {
      comments.push(evalToPgnTag(m.evalTagWhite));
    }
    if (typeof m.clockSeconds === 'number') {
      const h = Math.floor(m.clockSeconds / 3600);
      const min = Math.floor((m.clockSeconds % 3600) / 60);
      const sec = Math.floor(m.clockSeconds % 60);
      comments.push(`[%clk ${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}]`);
    }
    if (comments.length > 0) {
      tokens.push(`{${comments.join(' ')}}`);
    }
  }
  tokens.push(game.pgnResult);

  return `${headers.join('\n')}\n\n${tokens.join(' ')}\n`;
}

const PIECE_UNICODE: Record<string, string> = {
  wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', wk: '♔',
  bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛', bk: '♚',
};

function buildEvalSvg(analysis: StoredAnalysis): string {
  if (analysis.moves.length === 0) return '';
  const w = 680;
  const h = 120;
  const mid = h / 2;
  const pts = analysis.moves.map((m, idx) => {
    const x = analysis.moves.length === 1 ? w / 2 : (idx / (analysis.moves.length - 1)) * w;
    const val = scoreToChartValue(m.evalAfter);
    const y = mid - (val / 10) * (mid - 10);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:120px;background:#0f172a;border-radius:12px;">
    <line x1="0" y1="${mid}" x2="${w}" y2="${mid}" stroke="#334155" stroke-dasharray="4 4"/>
    <polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="${pts.join(' ')}"/>
  </svg>`;
}

/**
 * Generates a self-contained, offline-capable interactive HTML report for ONE single game.
 * Strictly privacy-safe: never includes profile data, other games, settings, or local paths!
 */
export function buildStandaloneShareHtml(
  game: StoredGame,
  analysis: StoredAnalysis | null,
  options: ShareOptions
): string {
  const parsed = parsePgnMoves(game.pgn);
  const fens: string[] = [parsed.startFen];
  const moveList: Array<{
    ply: number;
    moveNumber: number;
    color: string;
    san: string;
    evalText: string;
    cls: string;
    reason: string;
    best: string;
  }> = [];

  for (const m of parsed.moves) {
    fens.push(m.fenAfter);
    const an = analysis?.moves.find((x) => x.ply === m.ply);
    moveList.push({
      ply: m.ply,
      moveNumber: m.moveNumber,
      color: m.color,
      san: m.san,
      evalText: an ? formatScore(an.evalAfter) : m.evalTagWhite ? formatScore(m.evalTagWhite) : '',
      cls: an?.classification ?? '',
      reason: an?.brilliantReason ?? '',
      best: an?.bestMoveSan ?? '',
    });
  }

  // Verify board validity cleanly
  const startBoardCheck = new Chess(parsed.startFen);
  void startBoardCheck;

  const title = `${game.whiteName} vs. ${game.blackName} (${game.dateIso.slice(0, 10)})`;
  const brilliantMoves =
    options.includeBrilliants && analysis
      ? analysis.moves.filter((m) => m.classification === 'brilliant')
      : [];

  const summaryHtml =
    options.includeSummary && analysis
      ? `<div class="card">
          <h3>Zusammenfassung (${game.userColor === 'white' ? 'Weiß' : 'Schwarz'})</h3>
          <div class="grid">
            <div class="stat"><div class="label">Genauigkeit (Schätzung)</div><div class="val">${analysis.userSummary.accuracyEstimate.toFixed(1)} %</div></div>
            <div class="stat"><div class="label">Ø Verlust (ACPL)</div><div class="val">${analysis.userSummary.acpl} cp</div></div>
            <div class="stat"><div class="label">Brilliant</div><div class="val cyan">${analysis.userSummary.brilliant}</div></div>
            <div class="stat"><div class="label">Bester Zug</div><div class="val">${analysis.userSummary.best}</div></div>
            <div class="stat"><div class="label">Sehr gut / Gut / Okay</div><div class="val">${analysis.userSummary.excellent} / ${analysis.userSummary.good} / ${analysis.userSummary.ok}</div></div>
            <div class="stat"><div class="label">Ungenau / Fehler / Blunder</div><div class="val">${analysis.userSummary.inaccuracy} / ${analysis.userSummary.mistake} / ${analysis.userSummary.blunder}</div></div>
          </div>
          <p class="muted">Unabhängige SIGMA-ANALYSE-Einstufung (${escapeHtml(analysis.engineVersion)}, Tiefe ${analysis.depth}).</p>
        </div>`
      : '';

  const brilliantHtml =
    brilliantMoves.length > 0
      ? `<div class="card brilliant-box">
          <h3>Brilliant: ${brilliantMoves.length}</h3>
          ${brilliantMoves
            .map(
              (b) =>
                `<div class="item" onclick="go(${b.ply})" style="cursor:pointer;"><strong>${b.moveNumber}.${b.color === 'black' ? '.. ' : ' '}${escapeHtml(b.san)} — Brilliant</strong> (${formatScore(b.evalAfter)}): ${escapeHtml(b.brilliantReason ?? 'Taktisch gerechtfertigtes Opfer')}</div>`
            )
            .join('')}
        </div>`
      : '';

  const criticalHtml =
    options.includeCritical && analysis && analysis.criticalMoments.length > 0
      ? `<div class="card">
          <h3>Kritische Momente</h3>
          ${analysis.criticalMoments
            .map(
              (c) =>
                `<div class="item" onclick="go(${c.ply})" style="cursor:pointer;"><strong>${escapeHtml(c.title)}</strong> (${c.moveNumber}.${c.color === 'black' ? '..' : ''} ${escapeHtml(c.san)}) — ${escapeHtml(c.summary)}</div>`
            )
            .join('')}
        </div>`
      : '';

  const graphHtml =
    options.includeGraph && analysis
      ? `<div class="card"><h3>Bewertungsverlauf (Weiß-Sicht)</h3>${buildEvalSvg(analysis)}</div>`
      : '';

  const boardHtml = options.includeBoard
    ? `<div class="card">
        <div id="board" class="board"></div>
        <div class="controls">
          <button onclick="go(0)">⏮</button>
          <button onclick="go(ply-1)">◀</button>
          <span id="status">Startstellung</span>
          <button onclick="go(ply+1)">▶</button>
          <button onclick="go(fens.length-1)">⏭</button>
          <button onclick="flip()">Drehen</button>
        </div>
      </div>`
    : '';

  const movesHtml = options.includeMoves
    ? `<div class="card">
        <h3>Zugliste</h3>
        <div class="moves">
          ${moveList
            .map((m) => {
              const label = `${m.moveNumber}.${m.color === 'black' ? '.. ' : ' '}${m.san}`;
              const ev = options.includeEvals && m.evalText ? ` <span class="ev">${escapeHtml(m.evalText)}</span>` : '';
              const br = options.includeBrilliants && m.cls === 'brilliant' ? ` <span class="tag-br">Brilliant</span>` : '';
              return `<button class="mv" data-ply="${m.ply}" onclick="go(${m.ply})">${escapeHtml(label)}${ev}${br}</button>`;
            })
            .join('')}
        </div>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(title)} — SIGMA-ANALYSE</title>
<style>
  body{margin:0;padding:24px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1220;color:#e2e8f0;}
  .wrap{max-width:1040px;margin:0 auto;display:grid;gap:16px;}
  .card{background:#111b2e;border:1px solid #1e293b;border-radius:16px;padding:18px;}
  .brilliant-box{border-color:#06b6d4;background:#083344;}
  h1{margin:0 0 6px;font-size:22px;} h3{margin:0 0 12px;font-size:15px;}
  .muted{color:#94a3b8;font-size:12px;margin:6px 0 0;}
  .top{display:grid;grid-template-columns:minmax(280px,460px) 1fr;gap:16px;}
  @media(max-width:780px){.top{grid-template-columns:1fr;}}
  .board{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1/1;border-radius:10px;overflow:hidden;border:2px solid #334155;}
  .sq{display:flex;align-items:center;justify-content:center;font-size:clamp(22px,4.5vw,42px);user-select:none;}
  .light{background:#cbd5e1;color:#0f172a;} .dark{background:#475569;color:#0f172a;}
  .controls{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:10px;}
  button{background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:10px;padding:6px 12px;cursor:pointer;font-size:12px;}
  button:hover{background:#334155;}
  .moves{display:flex;flex-wrap:wrap;gap:6px;max-height:340px;overflow:auto;}
  .mv.active{background:#0284c7;border-color:#38bdf8;}
  .ev{color:#94a3b8;font-family:monospace;font-size:11px;}
  .tag-br{background:#06b6d4;color:#082f49;padding:1px 5px;border-radius:6px;font-weight:700;font-size:10px;}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;}
  .stat{background:#0f172a;border-radius:12px;padding:10px;}
  .stat .label{font-size:11px;color:#94a3b8;} .stat .val{font-size:18px;font-weight:700;margin-top:2px;}
  .cyan{color:#22d3ee;} .item{padding:8px 10px;border-radius:10px;background:#0f172a;margin-top:6px;font-size:12px;}
</style>
</head>
<body>
<div class="wrap">
  ${
    options.includeInfo
      ? `<div class="card">
          <h1>${escapeHtml(game.whiteName)} vs. ${escapeHtml(game.blackName)}</h1>
          <p class="muted">${escapeHtml(game.dateIso.slice(0, 10))} · Ergebnis: ${escapeHtml(game.pgnResult)} · ${escapeHtml(game.timeClass)} · ${escapeHtml(game.eco)} ${escapeHtml(game.openingName)}</p>
        </div>`
      : ''
  }
  ${summaryHtml}
  ${brilliantHtml}
  <div class="top">${boardHtml}${movesHtml}</div>
  ${graphHtml}
  ${criticalHtml}
  <p class="muted" style="text-align:center;">Erstellt mit SIGMA-ANALYSE · Einzelpartie-Export (keine weiteren Partien oder Profileinstellungen enthalten).</p>
</div>
<script>
const fens = ${JSON.stringify(fens)};
const moves = ${JSON.stringify(moveList)};
const map = ${JSON.stringify(PIECE_UNICODE)};
let ply = 0;
let flipped = ${game.userColor === 'black' ? 'true' : 'false'};
function parseFen(fen) {
  const rows = fen.split(' ')[0].split('/');
  const out = [];
  for (const r of rows) {
    const arr = [];
    for (const ch of r) {
      if (ch >= '1' && ch <= '8') { for (let i = 0; i < Number(ch); i++) arr.push(''); }
      else arr.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase());
    }
    out.push(arr);
  }
  return out;
}
function render() {
  const board = document.getElementById('board');
  if (board) {
    const grid = parseFen(fens[ply] || fens[0]);
    let html = '';
    for (let ri = 0; ri < 8; ri++) {
      const r = flipped ? 7 - ri : ri;
      for (let ci = 0; ci < 8; ci++) {
        const c = flipped ? 7 - ci : ci;
        const p = grid[r][c];
        const cls = (r + c) % 2 === 0 ? 'light' : 'dark';
        html += '<div class="sq ' + cls + '">' + (p ? (map[p] || '') : '') + '</div>';
      }
    }
    board.innerHTML = html;
  }
  const st = document.getElementById('status');
  if (st) {
    if (ply === 0) st.textContent = 'Startstellung';
    else {
      const m = moves[ply - 1];
      st.textContent = m ? (m.moveNumber + (m.color === 'black' ? '.. ' : '. ') + m.san + (m.evalText ? ' (' + m.evalText + ')' : '')) : ('Zug ' + ply);
    }
  }
  document.querySelectorAll('.mv').forEach(btn => {
    btn.classList.toggle('active', Number(btn.getAttribute('data-ply')) === ply);
  });
}
function go(n) { ply = Math.max(0, Math.min(fens.length - 1, n)); render(); }
function flip() { flipped = !flipped; render(); }
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') go(ply - 1);
  if (e.key === 'ArrowRight') go(ply + 1);
});
render();
</script>
</body>
</html>`;
}
