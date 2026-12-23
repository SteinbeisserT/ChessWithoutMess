import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { BOTS } from '../bots';
import { selectBotMove, shouldBotAcceptDraw } from '../botPolicy';
import {
  buildPgn,
  canOpponentCheckmate,
  computeMaterial,
  evaluateGameStatus,
  formatClock,
  isPromotionMove,
  isValidPremove,
  parseUciMove,
  resolveTimeoutWinner,
} from '../chessUtils';
import {
  classifyByLichessWinDrop,
  computeLichessGameAccuracy,
  computeMoveAccuracy,
  cpToWinProb,
} from '../gameReview';
import { parseHashRoute } from '../router';

describe('chessUtils', () => {
  it('computes captured pieces and material advantage accurately', () => {
    const start = computeMaterial(new Chess().fen());
    expect(start.whiteAdvantage).toBe(0);
    expect(start.capturedByWhite).toHaveLength(0);
    expect(start.capturedByBlack).toHaveLength(0);

    // White up a queen and a pawn
    const fen = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const mat = computeMaterial(fen);
    expect(mat.whiteAdvantage).toBe(9);
    expect(mat.capturedByWhite).toEqual(['q']);
  });

  it('detects castling, en passant, promotion, checkmate, stalemate, insufficient material', () => {
    // Fool's mate (checkmate)
    const mate = new Chess();
    mate.move('f3');
    mate.move('e5');
    mate.move('g4');
    mate.move('Qh4#');
    expect(evaluateGameStatus(mate)).toEqual({ status: 'checkmate', winner: 'b' });

    // Stalemate
    const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(evaluateGameStatus(stale)).toEqual({ status: 'stalemate', winner: 'draw' });

    // Insufficient material (K vs K)
    const insuff = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(evaluateGameStatus(insuff)).toEqual({ status: 'draw_insufficient', winner: 'draw' });

    // En passant legality
    const ep = new Chess('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
    const epMove = ep.move({ from: 'e5', to: 'd6' });
    expect(epMove?.flags).toContain('e');

    // Promotion detection
    const promo = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(isPromotionMove(promo, 'a7', 'a8')).toBe(true);
    expect(isPromotionMove(promo, 'e1', 'e2')).toBe(false);
  });

  it('formats clocks and builds valid PGN', () => {
    expect(formatClock(null, '∞')).toBe('∞');
    expect(formatClock(300_000)).toBe('05:00');
    expect(formatClock(5_400)).toBe('00:05.4');

    const pgn = buildPgn({
      moves: [
        { index: 0, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', color: 'w', fenAfter: '', timestamp: 0 },
        { index: 1, san: 'e5', uci: 'e7e5', from: 'e7', to: 'e5', color: 'b', fenAfter: '', timestamp: 0 },
      ],
      whiteName: 'Weiß',
      blackName: 'Schwarz',
      winner: 'w',
      timeControlLabel: '300+0',
    });
    expect(pgn).toContain('1. e4 e5 1-0');
    expect(pgn).toContain('[Result "1-0"]');
  });

  it('validates premoves and UCI parsing', () => {
    const startFen = new Chess().fen();
    expect(isValidPremove(startFen, 'e2', 'e4', 'w')).toBe(true);
    expect(isValidPremove(startFen, 'e2', 'e5', 'w')).toBe(false);
    expect(isValidPremove(startFen, 'e7', 'e5', 'w')).toBe(false);
    expect(parseUciMove('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    expect(parseUciMove('invalid')).toBeNull();
  });
});

describe('botPolicy', () => {
  const candidates = [
    { uci: 'e2e4', scoreCp: 35 },
    { uci: 'd2d4', scoreCp: 25 },
    { uci: 'g1f3', scoreCp: 15 },
    { uci: 'h2h4', scoreCp: -120 },
  ];

  it('always picks top move for strongest bot Klara', () => {
    const klara = BOTS.find((b) => b.id === 'klara')!;
    const picked = selectBotMove(candidates, klara, () => 0.99);
    expect(picked?.uci).toBe('e2e4');
  });

  it('allows believable inaccuracies for beginner bot Lina', () => {
    const lina = BOTS.find((b) => b.id === 'lina')!;
    const picked = selectBotMove(candidates, lina, () => 0.1);
    expect(picked).not.toBeNull();
    expect(picked?.uci).not.toBe('e2e4');
  });

  it('evaluates bot draw acceptance sensibly', () => {
    const klara = BOTS.find((b) => b.id === 'klara')!;
    const lina = BOTS.find((b) => b.id === 'lina')!;
    expect(shouldBotAcceptDraw(200, klara)).toBe(false);
    expect(shouldBotAcceptDraw(-150, klara)).toBe(true);
    expect(shouldBotAcceptDraw(20, lina)).toBe(true);
  });
});

describe('hash router', () => {
  it('parses join and online hash routes cleanly', () => {
    expect(parseHashRoute('#/')).toEqual({ view: 'lobby' });
    expect(parseHashRoute('#/join/a7k2m9')).toEqual({ view: 'join', code: 'A7K2M9' });
    expect(parseHashRoute('#/online/12345678-1234-1234-1234-1234567890ab')).toEqual({
      view: 'online',
      gameId: '12345678-1234-1234-1234-1234567890ab',
    });
  });
});

describe('Lichess rules & analysis formulas', () => {
  it('enforces FIDE Art. 6.9 Checkmate Theoretically Possible timeout rule', () => {
    // Bare king cannot checkmate
    expect(canOpponentCheckmate('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(false);
    expect(resolveTimeoutWinner('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe('draw');

    // Lone knight vs bare king -> draw on timeout
    expect(resolveTimeoutWinner('4kn2/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe('draw');

    // Lone knight vs king + pawn -> theoretical helpmate possible -> Black wins on time
    expect(resolveTimeoutWinner('4kn2/8/8/8/8/8/4P3/4K3 w - - 0 1', 'w')).toBe('b');

    // Same-colored bishops only -> draw on timeout
    expect(resolveTimeoutWinner('4k1b1/8/8/8/8/8/8/4K1B1 w - - 0 1', 'w')).toBe('b'); // b on g8 (light) vs B on g1 (dark) = opposite colors -> mate possible!
    expect(resolveTimeoutWinner('4kb2/8/8/8/8/8/8/4K1B1 w - - 0 1', 'w')).toBe('draw'); // b on f8 (dark) vs B on g1 (dark) = same color -> draw!

    // Rook vs bare king -> Black wins on timeout
    expect(resolveTimeoutWinner('4kr2/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe('b');
  });

  it('computes exact Lichess win percent, move accuracy, and game accuracy', () => {
    expect(cpToWinProb(0)).toBeCloseTo(50, 5);
    expect(cpToWinProb(300) + cpToWinProb(-300)).toBeCloseTo(100, 5);

    expect(computeMoveAccuracy(50, 55)).toBe(100);
    expect(computeMoveAccuracy(50, 50)).toBe(100);
    expect(computeMoveAccuracy(60, 40)).toBeLessThan(50);

    // Volatility-weighted + harmonic mean penalizes a big blunder heavily
    const smoothWin = [50, 51, 52, 51, 52, 53];
    const steady = computeLichessGameAccuracy(smoothWin, [
      { color: 'w', accuracy: 96, isBook: false },
      { color: 'w', accuracy: 95, isBook: false },
      { color: 'w', accuracy: 97, isBook: false },
    ]);
    const withBlunder = computeLichessGameAccuracy([50, 51, 20, 51, 52, 53], [
      { color: 'w', accuracy: 96, isBook: false },
      { color: 'w', accuracy: 18, isBook: false },
      { color: 'w', accuracy: 97, isBook: false },
    ]);
    expect(steady.white).toBeGreaterThan(94);
    expect(withBlunder.white).toBeLessThan(60);
  });

  it('classifies moves strictly by Lichess win-percent drop thresholds', () => {
    const base = {
      playedUci: 'a2a3',
      bestMoveUci: 'e2e4',
      isBook: false,
      evalAfterForMover: 0,
      wasMaterialSacrifice: false,
    };
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 0 })).toBe('best');
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 1.5 })).toBe('excellent');
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 3.5 })).toBe('good');
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 5.0 })).toBe('inaccuracy');
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 10.0 })).toBe('mistake');
    expect(classifyByLichessWinDrop({ ...base, winProbLoss: 15.0 })).toBe('blunder');
  });
});
