import { Chess, type Square } from 'chess.js';
import type { Locale, MoveRecord, PieceColor } from '../types/chess';
import { parseUciMove } from './chessUtils';
import { searchFallbackCandidates } from './fallbackEngine';
import { stockfishEngine } from './stockfishEngine';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface AnalyzedMove {
  index: number; // 0-based ply
  san: string;
  uci: string;
  from: string;
  to: string;
  color: PieceColor;
  classification: MoveClassification;
  evalWhiteCp: number; // normalized from White's perspective
  mateWhite: number | null; // positive = White mates in N, negative = Black mates in N
  cpLoss: number; // centipawn loss relative to best move before this ply
  winProbLoss: number; // 0..100 win percentage drop
  accuracy: number; // 0..100 per-move Lichess accuracy
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  openingName?: string;
}

export interface GameReviewResult {
  moves: AnalyzedMove[];
  startEvalWhiteCp: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteAcpl: number;
  blackAcpl: number;
  counts: Record<PieceColor, Record<MoveClassification, number>>;
}

/**
 * Compact curated opening book (space-separated SAN sequences) so common first
 * moves display the classic book icon and opening name.
 */
const BOOK_LINES: Array<{ line: string; name: Record<Locale, string> }> = [
  { line: 'e4 e5 Nf3 Nc6 Bb5', name: { de: 'Spanische Partie', en: 'Ruy Lopez' } },
  { line: 'e4 e5 Nf3 Nc6 Bc4 Bc5', name: { de: 'Italienische Partie', en: 'Italian Game' } },
  { line: 'e4 e5 Nf3 Nc6 Bc4 Nf6', name: { de: 'Zweispringerspiel', en: 'Two Knights Defense' } },
  { line: 'e4 e5 Nf3 Nc6 d4 exd4', name: { de: 'Schottische Partie', en: 'Scotch Game' } },
  { line: 'e4 e5 d4 exd4 c3', name: { de: 'Nordisches Gambit', en: 'Danish Gambit' } },
  { line: 'e4 e5 d4 exd4 Qxd4', name: { de: 'Mittelgambit', en: 'Center Game' } },
  { line: 'e4 e5 f4', name: { de: 'Königsgambit', en: 'King’s Gambit' } },
  { line: 'e4 e5 Nc3', name: { de: 'Wiener Partie', en: 'Vienna Game' } },
  { line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', name: { de: 'Sizilianische Verteidigung', en: 'Sicilian Defense' } },
  { line: 'e4 c5 Nf3 Nc6', name: { de: 'Sizilianische Verteidigung', en: 'Sicilian Defense' } },
  { line: 'e4 e6 d4 d5', name: { de: 'Französische Verteidigung', en: 'French Defense' } },
  { line: 'e4 c6 d4 d5', name: { de: 'Caro-Kann-Verteidigung', en: 'Caro-Kann Defense' } },
  { line: 'e4 d5 exd5 Qxd5', name: { de: 'Skandinavische Verteidigung', en: 'Scandinavian Defense' } },
  { line: 'd4 d5 c4 e6', name: { de: 'Abgelehntes Damengambit', en: 'Queen’s Gambit Declined' } },
  { line: 'd4 d5 c4 dxc4', name: { de: 'Angenommenes Damengambit', en: 'Queen’s Gambit Accepted' } },
  { line: 'd4 d5 c4 c6', name: { de: 'Slawische Verteidigung', en: 'Slav Defense' } },
  { line: 'd4 d5 Bf4 Nf6', name: { de: 'Londoner System', en: 'London System' } },
  { line: 'd4 Nf6 c4 g6 Nc3 Bg7', name: { de: 'Königsindisch', en: 'King’s Indian Defense' } },
  { line: 'd4 Nf6 c4 e6 Nc3 Bb4', name: { de: 'Nimzo-Indisch', en: 'Nimzo-Indian Defense' } },
  { line: 'c4 e5', name: { de: 'Englische Eröffnung', en: 'English Opening' } },
  { line: 'Nf3 d5', name: { de: 'Réti-Eröffnung', en: 'Réti Opening' } },
  { line: 'e4', name: { de: 'Königsbauern-Eröffnung', en: 'King’s Pawn Opening' } },
  { line: 'd4', name: { de: 'Damenbauern-Eröffnung', en: 'Queen’s Pawn Opening' } },
  { line: 'c4', name: { de: 'Englische Eröffnung', en: 'English Opening' } },
  { line: 'Nf3', name: { de: 'Réti-Eröffnung', en: 'Réti Opening' } },
];

function matchOpeningBook(sanHistory: string[], locale: Locale): string | null {
  if (sanHistory.length === 0 || sanHistory.length > 8) return null;
  const prefix = sanHistory.join(' ');
  for (const entry of BOOK_LINES) {
    if (entry.line === prefix || entry.line.startsWith(`${prefix} `)) {
      return entry.name[locale];
    }
  }
  return null;
}

/**
 * Exact Lichess centipawn-to-win-percent curve (lila `WinningChances.scala` / `AccuracyPercent.scala`).
 */
export function cpToWinProb(cp: number): number {
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Exact Lichess per-move accuracy (`AccuracyPercent.fromWinPercents`).
 * Includes the +1 uncertainty bonus clamped strictly to [0, 100].
 */
export function computeMoveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const diff = winBefore - winAfter;
  const raw = 103.16681 * Math.exp(-0.043544 * diff) - 3.16692;
  return Math.max(0, Math.min(100, raw + 1));
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Exact Lichess game accuracy aggregation (`AccuracyPercent.gameAccuracy`):
 * blends volatility-weighted mean and harmonic mean of per-move accuracies.
 * Sliding window size scales dynamically with game length (~10%, clamped to [2, 8]).
 */
export function computeLichessGameAccuracy(
  whiteWinSeries: number[],
  moves: Array<{ color: PieceColor; accuracy: number; isBook: boolean }>
): { white: number; black: number } {
  const totalPositions = whiteWinSeries.length;
  const windowSize = Math.max(2, Math.min(8, Math.round(totalPositions / 10)));

  const whiteWeighted: Array<{ acc: number; weight: number }> = [];
  const blackWeighted: Array<{ acc: number; weight: number }> = [];

  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i]!;
    if (mv.isBook) continue;

    // Sliding window ending right after move i's outcome (index i + 1) so the move's own swing is captured
    const winEnd = Math.min(totalPositions, i + 2);
    const winStart = Math.max(0, winEnd - windowSize);
    const slice = whiteWinSeries.slice(winStart, winEnd);
    const volatility = Math.max(0.5, Math.min(12, stdDev(slice)));

    if (mv.color === 'w') {
      whiteWeighted.push({ acc: mv.accuracy, weight: volatility });
    } else {
      blackWeighted.push({ acc: mv.accuracy, weight: volatility });
    }
  }

  const aggregate = (items: Array<{ acc: number; weight: number }>): number => {
    if (items.length === 0) return 100;
    const totalWeight = items.reduce((sum, it) => sum + it.weight, 0);
    const weightedMean =
      totalWeight > 0
        ? items.reduce((sum, it) => sum + it.acc * it.weight, 0) / totalWeight
        : 100;
    // Harmonic mean heavily penalizes blunders (guard against 0 division with floor 0.1)
    const harmonicMean =
      items.length / items.reduce((sum, it) => sum + 1 / Math.max(0.1, it.acc), 0);
    const combined = (weightedMean + harmonicMean) / 2;
    return Math.round(Math.max(0, Math.min(100, combined)) * 10) / 10;
  };

  return {
    white: aggregate(whiteWeighted),
    black: aggregate(blackWeighted),
  };
}

/** Format an evaluation score from White's perspective, e.g. "+1.4", "-0.3", "M3", "-M2". */
export function formatEvalWhite(evalWhiteCp: number, mateWhite: number | null): string {
  if (mateWhite !== null && mateWhite !== 0) {
    return mateWhite > 0 ? `M${Math.abs(mateWhite)}` : `-M${Math.abs(mateWhite)}`;
  }
  if (Math.abs(evalWhiteCp) >= 9000) {
    return evalWhiteCp > 0 ? 'M' : '-M';
  }
  const pawns = evalWhiteCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

/** Convert White eval to percentage (0..100) for vertical eval bar & SVG chart. */
export function evalToBarPercent(evalWhiteCp: number, mateWhite: number | null): number {
  if (mateWhite !== null) {
    return mateWhite > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1000, Math.min(1000, evalWhiteCp));
  return 50 + 48 * Math.tanh(clamped / 360);
}

function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  const parsed = parseUciMove(uci);
  if (!parsed) return null;
  try {
    const chess = new Chess(fen);
    const applied = chess.move({
      from: parsed.from as Square,
      to: parsed.to as Square,
      promotion: parsed.promotion,
    });
    return applied?.san ?? null;
  } catch {
    return null;
  }
}

interface PositionEval {
  whiteCp: number;
  mateWhite: number | null;
  bestMoveUci: string | null;
}

async function evaluateFenWhite(fen: string, forceFallback: boolean): Promise<PositionEval> {
  const chess = new Chess(fen);
  const turnSign = chess.turn() === 'w' ? 1 : -1;

  if (chess.isCheckmate()) {
    return {
      whiteCp: chess.turn() === 'w' ? -10000 : 10000,
      mateWhite: chess.turn() === 'w' ? -1 : 1,
      bestMoveUci: null,
    };
  }
  if (chess.isDraw()) {
    return { whiteCp: 0, mateWhite: null, bestMoveUci: null };
  }

  if (!forceFallback) {
    try {
      const res = await stockfishEngine.search({
        fen,
        depth: 10,
        moveTimeMs: 260,
        skillLevel: 20,
        multiPv: 1,
      });
      const rawCp = res.scoreCp ?? 0;
      const whiteCp = rawCp * turnSign;
      const mateWhite = res.scoreMate !== null ? res.scoreMate * turnSign : null;
      return { whiteCp, mateWhite, bestMoveUci: res.bestMove };
    } catch {
      // Fall through to lightweight evaluator
    }
  }

  const cands = searchFallbackCandidates(fen, 1);
  const top = cands[0];
  return {
    whiteCp: (top?.scoreCp ?? 0) * turnSign,
    mateWhite: null,
    bestMoveUci: top?.uci ?? null,
  };
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

/**
 * Classifies a move using Lichess's winning-chance drop thresholds (`Judgment.scala` / `Advice.scala`):
 * - Inaccuracy (?!): >= 5% win-probability drop (0.10 in [-1, 1] winning chances)
 * - Mistake (?):     >= 10% win-probability drop (0.20 in [-1, 1])
 * - Blunder (??):    >= 15% win-probability drop (0.30 in [-1, 1])
 */
export function classifyByLichessWinDrop(params: {
  playedUci: string;
  bestMoveUci: string | null;
  winProbLoss: number;
  isBook: boolean;
  evalAfterForMover: number;
  wasMaterialSacrifice: boolean;
}): MoveClassification {
  if (params.isBook) return 'book';
  if (
    params.wasMaterialSacrifice &&
    params.winProbLoss <= 2 &&
    params.evalAfterForMover >= 150
  ) {
    return 'brilliant';
  }
  if (params.winProbLoss >= 15) return 'blunder';
  if (params.winProbLoss >= 10) return 'mistake';
  if (params.winProbLoss >= 5) return 'inaccuracy';
  if (params.bestMoveUci === params.playedUci || params.winProbLoss <= 0.5) {
    return 'best';
  }
  if (params.winProbLoss <= 2.0) return 'excellent';
  return 'good';
}

function computeAcpl(cpLosses: number[]): number {
  if (cpLosses.length === 0) return 0;
  // Cap individual move loss at 1000 cp like Lichess so forced mates don't distort ACPL
  const capped = cpLosses.map((loss) => Math.max(0, Math.min(1000, loss)));
  return Math.round(capped.reduce((a, b) => a + b, 0) / capped.length);
}

export async function analyzeGame(params: {
  moves: MoveRecord[];
  locale: Locale;
  isCancelled: () => boolean;
  onProgress: (completed: number, total: number) => void;
}): Promise<GameReviewResult | null> {
  const { moves, locale, isCancelled, onProgress } = params;
  const totalPositions = moves.length + 1;
  const startFen = new Chess().fen();

  let forceFallback = false;
  try {
    const ok = await stockfishEngine.init();
    if (!ok) forceFallback = true;
  } catch {
    forceFallback = true;
  }

  const evals: PositionEval[] = [];
  onProgress(0, totalPositions);

  const startEval = await evaluateFenWhite(startFen, forceFallback);
  if (isCancelled()) return null;
  evals.push(startEval);
  onProgress(1, totalPositions);

  for (let i = 0; i < moves.length; i++) {
    if (isCancelled()) return null;
    const mv = moves[i]!;
    const posEval = await evaluateFenWhite(mv.fenAfter, forceFallback);
    if (isCancelled()) return null;
    evals.push(posEval);
    onProgress(i + 2, totalPositions);
  }

  const whiteWinSeries = evals.map((e) => cpToWinProb(e.whiteCp));
  const analyzedMoves: AnalyzedMove[] = [];
  const counts: Record<PieceColor, Record<MoveClassification, number>> = {
    w: emptyCounts(),
    b: emptyCounts(),
  };
  const whiteCpLosses: number[] = [];
  const blackCpLosses: number[] = [];
  const accInputs: Array<{ color: PieceColor; accuracy: number; isBook: boolean }> = [];
  const sanHistory: string[] = [];

  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i]!;
    sanHistory.push(mv.san);
    const fenBefore = i === 0 ? startFen : moves[i - 1]!.fenAfter;
    const before = evals[i]!;
    const after = evals[i + 1]!;

    const turnSign = mv.color === 'w' ? 1 : -1;
    const moverBeforeCp = before.whiteCp * turnSign;
    const moverAfterCp = after.whiteCp * turnSign;
    const cpLoss = Math.max(0, moverBeforeCp - moverAfterCp);

    const winBefore = mv.color === 'w' ? whiteWinSeries[i]! : 100 - whiteWinSeries[i]!;
    const winAfter = mv.color === 'w' ? whiteWinSeries[i + 1]! : 100 - whiteWinSeries[i + 1]!;
    const winProbLoss = Math.max(0, winBefore - winAfter);
    const accuracy = computeMoveAccuracy(winBefore, winAfter);

    const openingName = matchOpeningBook(sanHistory, locale);
    const isBook = Boolean(openingName);

    // Lightweight sacrifice heuristic for brilliant badge
    const pieceValues: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const beforeChess = new Chess(fenBefore);
    const movedPiece = beforeChess.get(mv.from as Square);
    const afterChess = new Chess(mv.fenAfter);
    const isAttacked = afterChess.isAttacked(mv.to as Square, mv.color === 'w' ? 'b' : 'w');
    const capturedVal = mv.captured ? (pieceValues[mv.captured] ?? 0) : 0;
    const movedVal = movedPiece ? (pieceValues[movedPiece.type] ?? 0) : 0;
    const wasMaterialSacrifice = isAttacked && movedVal >= 3 && movedVal > capturedVal + 1;

    const classification = classifyByLichessWinDrop({
      playedUci: mv.uci,
      bestMoveUci: before.bestMoveUci,
      winProbLoss,
      isBook,
      evalAfterForMover: moverAfterCp,
      wasMaterialSacrifice,
    });

    counts[mv.color][classification] += 1;
    accInputs.push({ color: mv.color, accuracy, isBook });
    if (!isBook) {
      if (mv.color === 'w') whiteCpLosses.push(cpLoss);
      else blackCpLosses.push(cpLoss);
    }

    analyzedMoves.push({
      index: i,
      san: mv.san,
      uci: mv.uci,
      from: mv.from,
      to: mv.to,
      color: mv.color,
      classification,
      evalWhiteCp: after.whiteCp,
      mateWhite: after.mateWhite,
      cpLoss,
      winProbLoss,
      accuracy,
      bestMoveUci: before.bestMoveUci,
      bestMoveSan: uciToSan(fenBefore, before.bestMoveUci),
      openingName: openingName ?? undefined,
    });
  }

  const gameAcc = computeLichessGameAccuracy(whiteWinSeries, accInputs);

  return {
    moves: analyzedMoves,
    startEvalWhiteCp: startEval.whiteCp,
    whiteAccuracy: gameAcc.white,
    blackAccuracy: gameAcc.black,
    whiteAcpl: computeAcpl(whiteCpLosses),
    blackAcpl: computeAcpl(blackCpLosses),
    counts,
  };
}

export function getCoachComment(move: AnalyzedMove, locale: Locale): string {
  const bestAlt =
    move.bestMoveSan && move.bestMoveSan !== move.san ? move.bestMoveSan : null;
  const winLossLabel =
    move.winProbLoss >= 5 ? ` (-${Math.round(move.winProbLoss)}%)` : '';

  if (locale === 'en') {
    switch (move.classification) {
      case 'book':
        return move.openingName
          ? `${move.san} is a book move (${move.openingName}).`
          : `${move.san} is a standard book move.`;
      case 'brilliant':
        return `${move.san} is brilliant! A bold tactical find.`;
      case 'best':
        return `${move.san} is the best move.`;
      case 'excellent':
        return `${move.san} is an excellent move.`;
      case 'good':
        return bestAlt
          ? `${move.san} is good. ${bestAlt} was slightly sharper.`
          : `${move.san} is a solid move.`;
      case 'inaccuracy':
        return bestAlt
          ? `${move.san} is an inaccuracy${winLossLabel}. Better was ${bestAlt}.`
          : `${move.san} is slightly imprecise${winLossLabel}.`;
      case 'mistake':
        return bestAlt
          ? `${move.san} is a mistake${winLossLabel}. ${bestAlt} was much stronger.`
          : `${move.san} is a mistake${winLossLabel}.`;
      case 'blunder':
        return bestAlt
          ? `${move.san} is a blunder${winLossLabel}! Best was ${bestAlt}.`
          : `${move.san} is a blunder${winLossLabel}!`;
    }
  }

  switch (move.classification) {
    case 'book':
      return move.openingName
        ? `${move.san} ist ein Buchzug (${move.openingName}).`
        : `${move.san} ist ein bekannter Eröffnungszug.`;
    case 'brilliant':
      return `${move.san} ist brillant! Ein starker taktischer Fund.`;
    case 'best':
      return `${move.san} ist der beste Zug.`;
    case 'excellent':
      return `${move.san} ist ein ausgezeichneter Zug.`;
    case 'good':
      return bestAlt
        ? `${move.san} ist gut. Etwas stärker war ${bestAlt}.`
        : `${move.san} ist ein solider Zug.`;
    case 'inaccuracy':
      return bestAlt
        ? `${move.san} ist ungenau${winLossLabel}. Besser war ${bestAlt}.`
        : `${move.san} ist eine leichte Ungenauigkeit${winLossLabel}.`;
    case 'mistake':
      return bestAlt
        ? `${move.san} ist ein Fehler${winLossLabel}. Stärker war ${bestAlt}.`
        : `${move.san} ist ein Fehler${winLossLabel}.`;
    case 'blunder':
      return bestAlt
        ? `${move.san} ist ein Patzer${winLossLabel}! Besser war ${bestAlt}.`
        : `${move.san} ist ein Patzer${winLossLabel}!`;
  }
}
