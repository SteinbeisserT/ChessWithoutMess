import { Chess } from 'chess.js';
import type { EngineCandidate } from './botPolicy';
import { PIECE_VALUES } from './chessUtils';

/**
 * Lightweight alpha-beta / material fallback used strictly if Web Worker
 * execution is blocked by the host browser environment.
 */
function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -9900 : 9900;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r]?.[c];
      if (!piece) continue;
      const base = PIECE_VALUES[piece.type] * 100;
      // Gentle center control bonus for pawns and minor pieces
      const centerDist = Math.abs(3.5 - r) + Math.abs(3.5 - c);
      const posBonus = piece.type === 'p' || piece.type === 'n' || piece.type === 'b' ? Math.round((4.5 - centerDist) * 6) : 0;
      const val = base + posBonus;
      score += piece.color === 'w' ? val : -val;
    }
  }
  return chess.turn() === 'w' ? score : -score;
}

export function searchFallbackCandidates(fen: string, maxCandidates = 6): EngineCandidate[] {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return [];

  const scored: EngineCandidate[] = moves.map((m) => {
    chess.move(m);
    // 1-ply reply check for hanging pieces
    const replies = chess.moves({ verbose: true });
    let worstReply = -Infinity;
    if (chess.isCheckmate()) {
      worstReply = -9900;
    } else if (chess.isDraw()) {
      worstReply = 0;
    } else {
      for (const reply of replies.slice(0, 24)) {
        chess.move(reply);
        const evalAfterReply = evaluateBoard(chess);
        chess.undo();
        if (evalAfterReply > worstReply) {
          worstReply = evalAfterReply;
        }
      }
    }
    const score = Number.isFinite(worstReply) ? -worstReply : -evaluateBoard(chess);
    chess.undo();

    return {
      uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      scoreCp: score,
    };
  });

  scored.sort((a, b) => b.scoreCp - a.scoreCp);
  return scored.slice(0, Math.max(1, maxCandidates));
}
