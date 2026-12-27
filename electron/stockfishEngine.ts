import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import os from 'node:os';
import { Chess } from 'chess.js';
import type {
  AnalysisProfile,
  AnalyzedMove,
  CompactAnalysis,
  EngineIntensity,
  EnginePvLine,
  EngineScore,
  StoredAnalysis,
  StoredGame,
} from '@/types/chess';
import {
  computePhaseStats,
  detectGamePhase,
  estimateMoveAccuracy,
  evaluateMoveLoss,
  extractCriticalMoments,
  summarizeMoves,
} from '@/lib/chess/evalMath';
import { computePgnHash } from './database';
import { parsePgnMoves } from '@/lib/chess/pgnParser';
import {
  parseBestMoveLine,
  parseUciInfoLine,
  toEnginePvLine,
  uciMoveToSan,
  type ParsedUciInfo,
} from '@/lib/engine/uciParser';

export interface NativeEvalOptions {
  depth: number;
  moveTimeMs?: number;
  multiPv?: number;
  chess960?: boolean;
  signal?: AbortSignal;
  onUpdate?: (depth: number, nps: number, pvLines: EnginePvLine[]) => void;
}

export interface NativeEvalResult {
  fen: string;
  depth: number;
  nps: number;
  searchMs: number;
  score: EngineScore;
  bestMoveUci: string | null;
  pvLines: EnginePvLine[];
}

/**
 * Compute exact duty-cycle sleep duration (ms) after a position search took `searchMs`
 * so the Stockfish process averages at most `cpuLimitPercent` of TOTAL logical CPU capacity.
 */
export function computeThrottlePauseMs(
  searchMs: number,
  cpuLimitPercent: number,
  threads: number,
  logicalCores: number
): number {
  if (cpuLimitPercent >= 99) return 0;
  const cores = Math.max(1, logicalCores || 4);
  const thr = Math.max(1, Math.min(cores, threads || 1));
  const targetShare = Math.max(0.03, Math.min(1, cpuLimitPercent / 100));
  const activeShare = Math.min(1, thr / cores);
  if (targetShare >= activeShare) {
    return 0; // Active threads alone already stay within the total-CPU budget
  }
  const dutyCycle = Math.max(0.05, Math.min(1, targetShare / activeShare));
  const rawPause = searchMs * ((1 - dutyCycle) / dutyCycle);
  // Clamp single pause slice so pausing/aborting stays responsive (<= 1500ms)
  return Math.max(0, Math.min(1500, Math.round(rawPause)));
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Analyse abgebrochen', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class NativeStockfishEngine {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private listeners = new Set<(line: string) => void>();
  private threads = 1;
  private hashMb = 128;
  private multiPv = 1;
  private chess960 = false;
  private lowPriorityApplied = true;
  private ready = false;
  public engineName = 'Stockfish 19';
  public engineAuthor: string | null = null;
  public lastSearchMs = 0;
  public lastDepth = 0;
  private activeSearchId = 0;

  constructor(private readonly binaryPath: string) {}

  getRuntimeInfo() {
    return {
      engineName: this.engineName,
      engineAuthor: this.engineAuthor,
      threads: this.threads,
      hashMb: this.hashMb,
      multiPv: this.multiPv,
      chess960: this.chess960,
      lowPriority: this.lowPriorityApplied,
      lastSearchMs: Math.round(this.lastSearchMs),
      lastDepth: this.lastDepth,
      pid: this.proc?.pid ?? null,
      alive: this.isAlive(),
    };
  }

  getPid(): number | null {
    return this.proc?.pid ?? null;
  }

  isAlive(): boolean {
    return Boolean(this.proc && !this.proc.killed && this.ready);
  }

  async start(opts: {
    threads: number;
    hashMb: number;
    multiPv: number;
    chess960?: boolean;
    lowPriority?: boolean;
  }): Promise<void> {
    this.threads = Math.max(1, Math.min(64, Math.round(opts.threads || 1)));
    this.hashMb = Math.max(16, Math.min(8192, Math.round(opts.hashMb || 128)));
    this.multiPv = Math.max(1, Math.min(5, Math.round(opts.multiPv || 1)));
    this.chess960 = Boolean(opts.chess960);

    if (this.proc && this.ready) {
      await this.configure(this.threads, this.hashMb, this.multiPv, this.chess960);
      this.applyPriority(opts.lowPriority !== false);
      return;
    }

    this.stopAndKill();

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(this.binaryPath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc = proc;
      this.buffer = '';
      this.ready = false;

      if (proc.pid && opts.lowPriority !== false) {
        this.applyPriority(true);
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.stopAndKill();
          reject(new Error('Stockfish hat nicht rechtzeitig auf uciok/readyok geantwortet.'));
        }
      }, 20000);

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.stopAndKill();
          reject(new Error(`Engine-Prozessfehler: ${err.message}`));
        }
      });

      proc.stdout.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString('utf8');
        const lines = this.buffer.split(/\r?\n/);
        this.buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!settled) {
            if (line.startsWith('id name ')) {
              this.engineName = line.slice('id name '.length).trim();
            } else if (line.startsWith('id author ')) {
              this.engineAuthor = line.slice('id author '.length).trim();
            } else if (line.trim() === 'uciok') {
              proc.stdin.write(`setoption name Threads value ${this.threads}\n`);
              proc.stdin.write(`setoption name Hash value ${this.hashMb}\n`);
              proc.stdin.write(`setoption name MultiPV value ${this.multiPv}\n`);
              proc.stdin.write(`setoption name UCI_Chess960 value ${this.chess960 ? 'true' : 'false'}\n`);
              proc.stdin.write('isready\n');
            } else if (line.trim() === 'readyok') {
              settled = true;
              clearTimeout(timer);
              this.ready = true;
              resolve();
            }
          }
          for (const listener of this.listeners) {
            listener(line);
          }
        }
      });

      proc.on('exit', () => {
        this.ready = false;
        this.proc = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Stockfish wurde während des Starts beendet.'));
        }
      });

      proc.stdin.write('uci\n');
    });
  }

  private applyPriority(low: boolean): void {
    const pid = this.proc?.pid;
    this.lowPriorityApplied = low;
    if (!pid) return;
    try {
      const target = low ? os.constants.priority.PRIORITY_LOW : os.constants.priority.PRIORITY_NORMAL;
      os.setPriority(pid, target);
    } catch {
      // Ignore if platform denies priority adjustment
    }
  }

  async configure(
    threads: number,
    hashMb: number,
    multiPv: number,
    chess960?: boolean,
    lowPriority?: boolean
  ): Promise<void> {
    this.threads = Math.max(1, Math.min(64, Math.round(threads || 1)));
    this.hashMb = Math.max(16, Math.min(8192, Math.round(hashMb || 128)));
    this.multiPv = Math.max(1, Math.min(5, Math.round(multiPv || 1)));
    if (typeof chess960 === 'boolean') this.chess960 = chess960;
    if (typeof lowPriority === 'boolean') this.applyPriority(lowPriority);
    if (!this.proc || !this.ready) return;
    this.send(`setoption name Threads value ${this.threads}`);
    this.send(`setoption name Hash value ${this.hashMb}`);
    this.send(`setoption name MultiPV value ${this.multiPv}`);
    this.send(`setoption name UCI_Chess960 value ${this.chess960 ? 'true' : 'false'}`);
    await this.waitReady();
  }

  private send(cmd: string): void {
    if (!this.proc || this.proc.killed || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write(`${cmd}\n`);
    } catch {
      // ignore broken pipe
    }
  }

  private waitReady(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.proc) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        this.listeners.delete(handler);
        resolve();
      }, 6000);
      const handler = (line: string) => {
        if (line.trim() === 'readyok') {
          clearTimeout(timer);
          this.listeners.delete(handler);
          resolve();
        }
      };
      this.listeners.add(handler);
      this.send('isready');
    });
  }

  async newGame(): Promise<void> {
    if (!this.proc || !this.ready) return;
    this.send('ucinewgame');
    await this.waitReady();
  }

  abortSearch(): void {
    this.activeSearchId++;
    this.send('stop');
  }

  evaluateFen(fen: string, opts: NativeEvalOptions): Promise<NativeEvalResult> {
    if (!this.proc || !this.ready) {
      return Promise.reject(new Error('Native Stockfish-Engine ist nicht gestartet.'));
    }

    const searchId = ++this.activeSearchId;
    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    if (typeof opts.multiPv === 'number' && opts.multiPv !== this.multiPv) {
      this.multiPv = Math.max(1, Math.min(5, Math.round(opts.multiPv)));
      this.send(`setoption name MultiPV value ${this.multiPv}`);
    }
    if (typeof opts.chess960 === 'boolean' && opts.chess960 !== this.chess960) {
      this.chess960 = opts.chess960;
      this.send(`setoption name UCI_Chess960 value ${this.chess960 ? 'true' : 'false'}`);
    }

    const startWall = performance.now();

    return new Promise((resolve, reject) => {
      const latestByPv = new Map<number, ParsedUciInfo>();
      let maxDepth = 0;
      let lastNps = 0;
      let finished = false;

      const cleanup = () => {
        this.listeners.delete(handler);
        opts.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        this.send('stop');
        cleanup();
        reject(new DOMException('Analyse abgebrochen', 'AbortError'));
      };

      const buildLines = (): EnginePvLine[] =>
        Array.from(latestByPv.values())
          .sort((a, b) => a.multipv - b.multipv)
          .map((info) => toEnginePvLine(info, fen));

      const handler = (line: string) => {
        if (finished || searchId !== this.activeSearchId) return;

        const info = parseUciInfoLine(line, sideToMove);
        if (info && !info.isBound) {
          const prev = latestByPv.get(info.multipv);
          if (!prev || info.depth >= prev.depth) {
            latestByPv.set(info.multipv, info);
          }
          if (info.depth > maxDepth) maxDepth = info.depth;
          if (info.nps) lastNps = info.nps;
          opts.onUpdate?.(maxDepth, lastNps, buildLines());
          return;
        }

        const bm = parseBestMoveLine(line);
        if (bm) {
          finished = true;
          cleanup();
          const pvLines = buildLines();
          const primary = pvLines[0];
          const score: EngineScore = primary?.score ?? { type: 'cp', value: 0 };
          const searchMs = Math.max(1, performance.now() - startWall);
          this.lastSearchMs = searchMs;
          this.lastDepth = maxDepth || opts.depth;
          resolve({
            fen,
            depth: maxDepth || opts.depth,
            nps: lastNps,
            searchMs,
            score,
            bestMoveUci: bm.bestmove ?? primary?.pvUci[0] ?? null,
            pvLines,
          });
        }
      };

      if (opts.signal?.aborted) {
        onAbort();
        return;
      }

      opts.signal?.addEventListener('abort', onAbort, { once: true });
      this.listeners.add(handler);

      this.send(`position fen ${fen}`);
      if (opts.moveTimeMs && opts.moveTimeMs > 0) {
        this.send(`go movetime ${Math.max(80, Math.round(opts.moveTimeMs))}`);
      } else {
        this.send(`go depth ${Math.max(6, Math.min(24, Math.round(opts.depth)))}`);
      }
    });
  }

  stopAndKill(immediate = false): void {
    this.activeSearchId++;
    this.ready = false;
    this.listeners.clear();
    if (this.proc) {
      const p = this.proc;
      const pid = p.pid;
      this.proc = null;
      try {
        if (p.stdin.writable) p.stdin.write('quit\n');
      } catch {
        // ignore
      }
      if (immediate) {
        try {
          p.stdin.destroy();
          p.stdout.destroy();
          p.stderr.destroy();
        } catch {
          // ignore
        }
        try {
          if (!p.killed) p.kill('SIGKILL');
        } catch {
          // ignore
        }
        // Guarantee zero orphaned Stockfish processes on Windows during app exit!
        if (process.platform === 'win32' && pid) {
          try {
            execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
              stdio: 'ignore',
              windowsHide: true,
              timeout: 1500,
            });
          } catch {
            // Process already exited cleanly
          }
        }
      } else {
        setTimeout(() => {
          try {
            if (!p.killed) p.kill();
          } catch {
            // ignore
          }
        }, 250);
      }
    }
  }
}

function terminalPositionEval(fen: string): NativeEvalResult | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const score: EngineScore = {
        type: 'mate',
        value: chess.turn() === 'b' ? 1 : -1,
      };
      return { fen, depth: 0, nps: 0, searchMs: 0, score, bestMoveUci: null, pvLines: [] };
    }
    if (
      chess.isDraw() ||
      chess.isStalemate() ||
      chess.isInsufficientMaterial() ||
      chess.isThreefoldRepetition()
    ) {
      return { fen, depth: 0, nps: 0, searchMs: 0, score: { type: 'cp', value: 0 }, bestMoveUci: null, pvLines: [] };
    }
  } catch {
    return null;
  }
  return null;
}

export interface AnalyzeGameNativeOptions {
  engine: NativeStockfishEngine;
  game: StoredGame;
  profile: AnalysisProfile;
  intensity: EngineIntensity;
  depth: number;
  moveTimeMs: number;
  multiPv: number;
  threads: number;
  cpuLimitPercent: number;
  signal?: AbortSignal;
  isPaused?: () => boolean;
  onProgress?: (p: {
    currentPly: number;
    totalPlies: number;
    currentDepth: number;
    nps: number;
    pauseMs: number;
  }) => void;
}

export async function analyzeGameNative(
  opts: AnalyzeGameNativeOptions
): Promise<StoredAnalysis> {
  const {
    engine,
    game,
    profile,
    intensity,
    depth,
    moveTimeMs,
    multiPv,
    threads,
    cpuLimitPercent,
    signal,
    isPaused,
    onProgress,
  } = opts;

  if (!game.isStandardVariant) {
    throw new Error(`Variante „${game.rules}“ wird aktuell nicht für Standard-Stockfish-Analysen unterstützt.`);
  }

  const parsed = parsePgnMoves(game.pgn);
  if (parsed.error || parsed.moves.length === 0) {
    throw new Error(parsed.error ?? 'Partie enthält keine gültigen Züge.');
  }

  const logicalCores = Math.max(1, os.cpus().length || 4);
  await engine.newGame();

  const totalPlies = parsed.moves.length;
  const uniqueFens: string[] = [parsed.startFen, ...parsed.moves.map((m) => m.fenAfter)];
  const positionEvals: NativeEvalResult[] = [];
  let lastProgressEmit = 0;

  for (let i = 0; i < uniqueFens.length; i++) {
    while (isPaused && isPaused()) {
      if (signal?.aborted) {
        throw new DOMException('Analyse abgebrochen', 'AbortError');
      }
      await abortableSleep(180, signal);
    }
    if (signal?.aborted) {
      throw new DOMException('Analyse abgebrochen', 'AbortError');
    }

    const fen = uniqueFens[i];
    const term = terminalPositionEval(fen);
    let pauseMs = 0;
    if (term) {
      positionEvals.push(term);
    } else {
      const evalRes = await engine.evaluateFen(fen, {
        depth,
        moveTimeMs,
        multiPv,
        chess960: game.rules === 'chess960',
        signal,
        onUpdate: (liveDepth, nps) => {
          const now = Date.now();
          if (now - lastProgressEmit >= 450) {
            lastProgressEmit = now;
            onProgress?.({ currentPly: i, totalPlies, currentDepth: liveDepth, nps, pauseMs: 0 });
          }
        },
      });
      positionEvals.push(evalRes);

      // True duty-cycle CPU throttle between positions (never restarts Stockfish!)
      pauseMs = computeThrottlePauseMs(evalRes.searchMs, cpuLimitPercent, threads, logicalCores);
      if (pauseMs > 0) {
        onProgress?.({
          currentPly: Math.min(i + 1, totalPlies),
          totalPlies,
          currentDepth: evalRes.depth,
          nps: evalRes.nps,
          pauseMs,
        });
        await abortableSleep(pauseMs, signal);
      }
    }

    onProgress?.({
      currentPly: Math.min(i, totalPlies),
      totalPlies,
      currentDepth: positionEvals[positionEvals.length - 1]?.depth ?? depth,
      nps: positionEvals[positionEvals.length - 1]?.nps ?? 0,
      pauseMs,
    });
  }

  const analyzedMoves: AnalyzedMove[] = [];
  for (let i = 0; i < parsed.moves.length; i++) {
    const m = parsed.moves[i];
    const before = positionEvals[i];
    const after = positionEvals[i + 1];

    const effectiveAfterScore: EngineScore = m.isCheckmate
      ? { type: 'mate', value: m.color === 'white' ? 1 : -1 }
      : after.score;

    const bestMoveUci = before.bestMoveUci;
    const bestMoveSan = bestMoveUci ? uciMoveToSan(m.fenBefore, bestMoveUci) : null;

    const metrics = evaluateMoveLoss(
      before.score,
      effectiveAfterScore,
      m.color,
      m.uci,
      bestMoveUci,
      { fenBefore: m.fenBefore, pvLines: before.pvLines }
    );

    const isUserMove = m.color === game.userColor;
    const phase = detectGamePhase(m.fenBefore, m.ply);

    analyzedMoves.push({
      ply: m.ply,
      moveNumber: m.moveNumber,
      color: m.color,
      san: m.san,
      uci: m.uci,
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      evalBefore: before.score,
      evalAfter: effectiveAfterScore,
      bestMoveUci,
      bestMoveSan,
      cpLoss: metrics.cpLoss,
      winProbBefore: metrics.winProbBefore,
      winProbAfter: metrics.winProbAfter,
      winProbLoss: metrics.winProbLoss,
      classification: metrics.classification,
      brilliantReason: metrics.brilliantReason,
      depth: before.depth || depth,
      pvLines: before.pvLines,
      phase,
      isUserMove,
      isCritical: false,
      clockSeconds: m.clockSeconds,
      comment: m.comment,
    });
  }

  const criticalMoments = extractCriticalMoments(analyzedMoves, 12);
  const criticalPlies = new Set(criticalMoments.map((c) => c.ply));
  for (const am of analyzedMoves) {
    am.isCritical = criticalPlies.has(am.ply);
  }

  const whiteMoves = analyzedMoves.filter((m) => m.color === 'white');
  const blackMoves = analyzedMoves.filter((m) => m.color === 'black');
  const userMoves = analyzedMoves.filter((m) => m.isUserMove);
  const opponentMoves = analyzedMoves.filter((m) => !m.isUserMove);

  return {
    gameId: game.id,
    profile,
    pgnHash: game.pgnHash || computePgnHash(game.pgn),
    source: 'local_stockfish',
    engineVersion: engine.engineName,
    engineName: engine.engineName,
    intensity,
    depth,
    moveTimeMs,
    multiPv,
    analyzedAt: Date.now(),
    moves: analyzedMoves,
    criticalMoments,
    whiteSummary: summarizeMoves(whiteMoves),
    blackSummary: summarizeMoves(blackMoves),
    userSummary: summarizeMoves(userMoves),
    opponentSummary: summarizeMoves(opponentMoves),
    phaseStatsUser: computePhaseStats(userMoves),
  };
}

/**
 * Selects evenly spaced representative user-move indices across opening, middlegame & endgame
 * (up to `maxSamples`, default 12). Guarantees real Stockfish evaluation at a fraction of the cost!
 */
export function selectRepresentativeUserMoveIndices(
  totalMoves: Array<{ color: 'white' | 'black' }>,
  userColor: 'white' | 'black',
  maxSamples = 12
): number[] {
  const userIndices: number[] = [];
  for (let i = 0; i < totalMoves.length; i++) {
    if (totalMoves[i].color === userColor) {
      userIndices.push(i);
    }
  }
  if (userIndices.length <= maxSamples) return userIndices;
  const chosen: number[] = [];
  const step = (userIndices.length - 1) / (maxSamples - 1);
  for (let s = 0; s < maxSamples; s++) {
    const idx = userIndices[Math.round(s * step)];
    if (!chosen.includes(idx)) chosen.push(idx);
  }
  return chosen;
}

export async function analyzeGameCompactNative(opts: {
  engine: NativeStockfishEngine;
  game: StoredGame;
  depth?: number;
  threads: number;
  cpuLimitPercent: number;
  maxSamples?: number;
  signal?: AbortSignal;
  isPaused?: () => boolean;
  onProgress?: (p: {
    currentPly: number;
    totalPlies: number;
    currentDepth: number;
    nps: number;
    pauseMs: number;
  }) => void;
}): Promise<CompactAnalysis> {
  const {
    engine,
    game,
    depth = 9,
    threads,
    cpuLimitPercent,
    maxSamples = 12,
    signal,
    isPaused,
    onProgress,
  } = opts;

  if (!game.isStandardVariant) {
    throw new Error(`Variante „${game.rules}“ wird aktuell nicht unterstützt.`);
  }
  const parsed = parsePgnMoves(game.pgn);
  if (parsed.error || parsed.moves.length === 0) {
    throw new Error(parsed.error ?? 'Partie enthält keine gültigen Züge.');
  }

  const sampleIndices = selectRepresentativeUserMoveIndices(parsed.moves, game.userColor, maxSamples);
  const logicalCores = Math.max(1, os.cpus().length || 4);
  await engine.newGame();

  // Deduplicate FEN evaluations (consecutive moves share FENs)
  const evalCache = new Map<string, NativeEvalResult>();
  const evalFen = async (fen: string, plyIdx: number): Promise<NativeEvalResult> => {
    const cached = evalCache.get(fen);
    if (cached) return cached;
    const term = terminalPositionEval(fen);
    if (term) {
      evalCache.set(fen, term);
      return term;
    }
    const res = await engine.evaluateFen(fen, {
      depth,
      multiPv: 1,
      chess960: game.rules === 'chess960',
      signal,
    });
    evalCache.set(fen, res);
    const pauseMs = computeThrottlePauseMs(res.searchMs, cpuLimitPercent, threads, logicalCores);
    onProgress?.({
      currentPly: plyIdx,
      totalPlies: sampleIndices.length,
      currentDepth: res.depth,
      nps: res.nps,
      pauseMs,
    });
    if (pauseMs > 0) await abortableSleep(pauseMs, signal);
    return res;
  };

  let totalCpLoss = 0;
  let totalAcc = 0;
  let goodOrBetter = 0;
  let okCount = 0;
  let inaccCount = 0;
  let mistakeCount = 0;
  let blunderCount = 0;
  let evaluatedMoves = 0;

  for (let s = 0; s < sampleIndices.length; s++) {
    while (isPaused && isPaused()) {
      if (signal?.aborted) throw new DOMException('Analyse abgebrochen', 'AbortError');
      await abortableSleep(180, signal);
    }
    if (signal?.aborted) throw new DOMException('Analyse abgebrochen', 'AbortError');

    const m = parsed.moves[sampleIndices[s]];
    const before = await evalFen(m.fenBefore, s + 1);
    const after = m.isCheckmate
      ? {
          fen: m.fenAfter,
          depth: 0,
          nps: 0,
          searchMs: 0,
          score: { type: 'mate' as const, value: m.color === 'white' ? 1 : -1 },
          bestMoveUci: null,
          pvLines: [],
        }
      : await evalFen(m.fenAfter, s + 1);

    const metrics = evaluateMoveLoss(before.score, after.score, m.color, m.uci, before.bestMoveUci);
    evaluatedMoves++;
    totalCpLoss += Math.min(600, metrics.cpLoss);
    totalAcc += estimateMoveAccuracy(metrics.winProbLoss);

    if (
      metrics.classification === 'brilliant' ||
      metrics.classification === 'best' ||
      metrics.classification === 'excellent' ||
      metrics.classification === 'good'
    ) {
      goodOrBetter++;
    } else if (metrics.classification === 'ok') {
      okCount++;
    } else if (metrics.classification === 'inaccuracy') {
      inaccCount++;
    } else if (metrics.classification === 'mistake') {
      mistakeCount++;
    } else {
      blunderCount++;
    }
  }

  const totalUserMoves = parsed.moves.filter((m) => m.color === game.userColor).length;
  const denom = Math.max(1, evaluatedMoves);

  return {
    gameId: game.id,
    pgnHash: game.pgnHash || computePgnHash(game.pgn),
    profile: 'compact',
    source: 'local_stockfish',
    confidence: 'compact_estimate',
    engineVersion: engine.engineName,
    depth,
    analyzedAt: Date.now(),
    totalUserMoves,
    sampledMoves: evaluatedMoves,
    accuracyEstimate: Math.round((totalAcc / denom) * 10) / 10,
    acpl: Math.round(totalCpLoss / denom),
    goodOrBetterRate: Math.round((goodOrBetter / denom) * 1000) / 10,
    okRate: Math.round((okCount / denom) * 1000) / 10,
    inaccuracyRate: Math.round((inaccCount / denom) * 1000) / 10,
    mistakeRate: Math.round((mistakeCount / denom) * 1000) / 10,
    blunderRate: Math.round((blunderCount / denom) * 1000) / 10,
    brilliantChecked: false, // Honest! Compact sampling cannot guarantee Brilliant detection!
    result: game.result,
    eco: game.eco,
    openingName: game.openingName,
    moveCount: game.moveCount,
  };
}
