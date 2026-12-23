import { Chess, type Square } from 'chess.js';
import type {
  GameStatus,
  MaterialSummary,
  MoveRecord,
  PieceColor,
  PieceType,
  PromotionPiece,
} from '../types/chess';

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const STARTING_COUNTS: Record<PieceType, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const CAPTURE_ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p'];

export function computeMaterial(fen: string): MaterialSummary {
  const boardPart = fen.split(' ')[0] ?? '';
  const whiteCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const blackCounts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  for (const ch of boardPart) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const lower = ch.toLowerCase() as PieceType;
    if (!(lower in whiteCounts)) continue;
    if (ch === lower) {
      blackCounts[lower] += 1;
    } else {
      whiteCounts[lower] += 1;
    }
  }

  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];
  let whiteScore = 0;
  let blackScore = 0;

  for (const p of CAPTURE_ORDER) {
    whiteScore += whiteCounts[p] * PIECE_VALUES[p];
    blackScore += blackCounts[p] * PIECE_VALUES[p];
    const missingBlack = Math.max(0, STARTING_COUNTS[p] - blackCounts[p]);
    const missingWhite = Math.max(0, STARTING_COUNTS[p] - whiteCounts[p]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(p);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(p);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteScore - blackScore,
  };
}

export function findKingSquare(chess: Chess, color: PieceColor): Square | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r]?.[c];
      if (piece && piece.type === 'k' && piece.color === color) {
        return piece.square;
      }
    }
  }
  return null;
}

export function evaluateGameStatus(chess: Chess): {
  status: GameStatus;
  winner: PieceColor | 'draw' | null;
} {
  if (chess.isCheckmate()) {
    return {
      status: 'checkmate',
      winner: chess.turn() === 'w' ? 'b' : 'w',
    };
  }
  if (chess.isStalemate()) {
    return { status: 'stalemate', winner: 'draw' };
  }
  if (chess.isThreefoldRepetition()) {
    return { status: 'draw_threefold', winner: 'draw' };
  }
  if (chess.isInsufficientMaterial()) {
    return { status: 'draw_insufficient', winner: 'draw' };
  }
  if (chess.isDraw()) {
    // Remaining draw condition in chess.js is the 50-move rule
    return { status: 'draw_fifty', winner: 'draw' };
  }
  return { status: 'playing', winner: null };
}

/**
 * Checks whether `opponentColor` can theoretically deliver checkmate against
 * the opposing king by any possible sequence of legal moves (Lichess / Scalachess
 * / FIDE Laws of Chess Art. 6.9 "Checkmate Theoretically Possible" standard).
 */
export function canOpponentCheckmate(fen: string, opponentColor: PieceColor): boolean {
  const chess = new Chess(fen);
  const board = chess.board();
  const opp = { p: 0, n: 0, bLight: 0, bDark: 0, r: 0, q: 0 };
  const def = { p: 0, n: 0, bLight: 0, bDark: 0, r: 0, q: 0 };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r]?.[c];
      if (!piece || piece.type === 'k') continue;
      const target = piece.color === opponentColor ? opp : def;
      if (piece.type === 'b') {
        const isLight = (r + c) % 2 === 0;
        if (isLight) target.bLight += 1;
        else target.bDark += 1;
      } else {
        target[piece.type] += 1;
      }
    }
  }

  // Opponent with pawn, queen, or rook can always theoretically checkmate
  if (opp.p > 0 || opp.q > 0 || opp.r > 0) return true;

  const oppBishops = opp.bLight + opp.bDark;

  // Bare king cannot checkmate
  if (opp.n === 0 && oppBishops === 0) return false;

  // Two knights, bishop + knight, or opposite-colored bishop pair can mate
  if (opp.n >= 2) return true;
  if (opp.n >= 1 && oppBishops >= 1) return true;
  if (opp.bLight > 0 && opp.bDark > 0) return true;

  // Lone knight: checkmate is theoretically possible iff defender has any piece/pawn to block
  if (opp.n === 1 && oppBishops === 0) {
    return def.p > 0 || def.q > 0 || def.r > 0 || def.n > 0 || def.bLight + def.bDark > 0;
  }

  // Only same-colored bishop(s): mate possible if defender has a pawn/queen/rook/knight
  // or a bishop on the opposite square color
  if (opp.bLight > 0 && opp.bDark === 0) {
    return def.p > 0 || def.q > 0 || def.r > 0 || def.n > 0 || def.bDark > 0;
  }
  if (opp.bDark > 0 && opp.bLight === 0) {
    return def.p > 0 || def.q > 0 || def.r > 0 || def.n > 0 || def.bLight > 0;
  }

  return false;
}

/**
 * Resolves a flag fall according to Lichess / FIDE Art. 6.9 rules:
 * returns 'draw' if the opponent cannot theoretically checkmate.
 */
export function resolveTimeoutWinner(fen: string, flaggedColor: PieceColor): PieceColor | 'draw' {
  const opponentColor: PieceColor = flaggedColor === 'w' ? 'b' : 'w';
  return canOpponentCheckmate(fen, opponentColor) ? opponentColor : 'draw';
}

export function isGameOverStatus(status: GameStatus): boolean {
  return (
    status === 'checkmate' ||
    status === 'stalemate' ||
    status === 'draw_threefold' ||
    status === 'draw_fifty' ||
    status === 'draw_insufficient' ||
    status === 'draw_agreement' ||
    status === 'resigned' ||
    status === 'timeout'
  );
}

export function isPromotionMove(chess: Chess, from: string, to: string): boolean {
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== 'p') return false;
  const targetRank = to[1];
  if ((piece.color === 'w' && targetRank !== '8') || (piece.color === 'b' && targetRank !== '1')) {
    return false;
  }
  const legalMoves = chess.moves({ square: from as Square, verbose: true });
  return legalMoves.some((m) => m.to === to && m.flags.includes('p'));
}

export function parseUciMove(uci: string): {
  from: string;
  to: string;
  promotion?: PromotionPiece;
} | null {
  const trimmed = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) return null;
  const from = trimmed.slice(0, 2);
  const to = trimmed.slice(2, 4);
  const promo = trimmed.length === 5 ? (trimmed[4] as PromotionPiece) : undefined;
  return { from, to, promotion: promo };
}

export function formatClock(ms: number | null, unlimitedLabel = '∞'): string {
  if (ms === null) return unlimitedLabel;
  const clamped = Math.max(0, Math.ceil(ms / 100) * 100);
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (ms < 10_000 && ms > 0) {
    const tenths = Math.floor((ms % 1000) / 100);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function buildPgn(params: {
  moves: MoveRecord[];
  whiteName: string;
  blackName: string;
  winner: PieceColor | 'draw' | null;
  timeControlLabel: string;
  site?: string;
}): string {
  const { moves, whiteName, blackName, winner, timeControlLabel, site = 'Mitternachts-Salon' } = params;
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  const result = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : winner === 'draw' ? '1/2-1/2' : '*';

  const headers = [
    `[Event "Salon-Partie"]`,
    `[Site "${site}"]`,
    `[Date "${dateStr}"]`,
    `[White "${whiteName.replace(/"/g, "'")}"]`,
    `[Black "${blackName.replace(/"/g, "'")}"]`,
    `[Result "${result}"]`,
    `[TimeControl "${timeControlLabel}"]`,
  ];

  const bodyParts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const whiteMove = moves[i];
    const blackMove = moves[i + 1];
    const moveNumber = Math.floor(i / 2) + 1;
    if (whiteMove && blackMove) {
      bodyParts.push(`${moveNumber}. ${whiteMove.san} ${blackMove.san}`);
    } else if (whiteMove) {
      bodyParts.push(`${moveNumber}. ${whiteMove.san}`);
    }
  }
  bodyParts.push(result);

  return `${headers.join('\n')}\n\n${bodyParts.join(' ')}\n`;
}

export function pairMoves(moves: MoveRecord[]): Array<{
  moveNumber: number;
  white: MoveRecord;
  black?: MoveRecord;
}> {
  const pairs: Array<{ moveNumber: number; white: MoveRecord; black?: MoveRecord }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    const white = moves[i];
    if (!white) continue;
    pairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white,
      black: moves[i + 1],
    });
  }
  return pairs;
}

export function isValidPremove(fen: string, from: string, to: string, pieceColor: PieceColor): boolean {
  if (from === to) return false;
  const chess = new Chess(fen);
  const piece = chess.get(from as Square);
  if (!piece || piece.color !== pieceColor) return false;

  const fromFile = from.charCodeAt(0) - 97;
  const fromRank = parseInt(from[1] ?? '1', 10) - 1;
  const toFile = to.charCodeAt(0) - 97;
  const toRank = parseInt(to[1] ?? '1', 10) - 1;
  const df = Math.abs(toFile - fromFile);
  const dr = Math.abs(toRank - fromRank);

  switch (piece.type) {
    case 'p': {
      const dir = pieceColor === 'w' ? 1 : -1;
      const startRank = pieceColor === 'w' ? 1 : 6;
      const rankDiff = toRank - fromRank;
      if (df === 0 && rankDiff === dir) return true;
      if (df === 0 && rankDiff === 2 * dir && fromRank === startRank) return true;
      if (df === 1 && rankDiff === dir) return true; // speculative capture or en passant
      return false;
    }
    case 'n':
      return (df === 1 && dr === 2) || (df === 2 && dr === 1);
    case 'b':
      return df === dr && df > 0;
    case 'r':
      return (df === 0 || dr === 0) && df + dr > 0;
    case 'q':
      return df === dr || df === 0 || dr === 0;
    case 'k':
      return (df <= 1 && dr <= 1) || (dr === 0 && df === 2);
  }
}

export function indexToSquare(fileIdx: number, rankIdx: number): Square {
  const file = String.fromCharCode(97 + Math.max(0, Math.min(7, fileIdx)));
  const rank = String(Math.max(1, Math.min(8, rankIdx + 1)));
  return `${file}${rank}` as Square;
}

export function squareToIndices(square: string): { fileIdx: number; rankIdx: number } {
  return {
    fileIdx: square.charCodeAt(0) - 97,
    rankIdx: parseInt(square[1] ?? '1', 10) - 1,
  };
}
