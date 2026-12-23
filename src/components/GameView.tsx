import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import { ArrowLeft, Check, Copy, Loader2, Share2, WifiOff } from 'lucide-react';
import { getBotById } from '../lib/bots';
import {
  computeMaterial,
  findKingSquare,
  indexToSquare,
  isGameOverStatus,
  parseUciMove,
  squareToIndices,
} from '../lib/chessUtils';
import {
  analyzeGame,
  evalToBarPercent,
  formatEvalWhite,
  type GameReviewResult,
} from '../lib/gameReview';
import { t, type TranslationKey } from '../lib/i18n';
import { buildInviteUrl } from '../lib/supabaseClient';
import { useChessStore } from '../store/useChessStore';
import { type PieceColor } from '../types/chess';
import { MovePanel, type SidePanelMode } from './MovePanel';
import { PlayerBar } from './PlayerBar';
import { PromotionDialog } from './PromotionDialog';
import { ReviewBadge } from './ReviewBadge';
import { SALON_PIECES, preloadSalonPieces } from './SalonPieces';
import { VictorySparks } from './VictorySparks';

const START_FEN = new Chess().fen();

function getStatusLabelKey(status: string): TranslationKey {
  switch (status) {
    case 'checkmate':
      return 'statusCheckmate';
    case 'stalemate':
      return 'statusStalemate';
    case 'draw_threefold':
      return 'statusThreefold';
    case 'draw_fifty':
      return 'statusFifty';
    case 'draw_insufficient':
      return 'statusInsufficient';
    case 'draw_agreement':
      return 'statusDrawAgreement';
    case 'resigned':
      return 'statusResigned';
    case 'timeout':
      return 'statusTimeout';
    default:
      return 'statusCheckmate';
  }
}

export function GameView() {
  const locale = useChessStore((s) => s.locale);
  const mode = useChessStore((s) => s.mode);
  const botId = useChessStore((s) => s.botId);
  const playerColor = useChessStore((s) => s.playerColor);
  const boardOrientation = useChessStore((s) => s.boardOrientation);
  const timeControlId = useChessStore((s) => s.timeControlId);
  const fen = useChessStore((s) => s.fen);
  const moves = useChessStore((s) => s.moves);
  const viewPlyIndex = useChessStore((s) => s.viewPlyIndex);
  const status = useChessStore((s) => s.status);
  const winner = useChessStore((s) => s.winner);
  const whiteTimeMs = useChessStore((s) => s.whiteTimeMs);
  const blackTimeMs = useChessStore((s) => s.blackTimeMs);
  const isBotThinking = useChessStore((s) => s.isBotThinking);
  const hint = useChessStore((s) => s.hint);
  const selectedSquare = useChessStore((s) => s.selectedSquare);
  const pendingPremove = useChessStore((s) => s.pendingPremove);
  const onlineGame = useChessStore((s) => s.onlineGame);
  const onlineUserId = useChessStore((s) => s.onlineUserId);
  const connectionState = useChessStore((s) => s.connectionState);
  const announcement = useChessStore((s) => s.announcement);

  const handleSquareClick = useChessStore((s) => s.handleSquareClick);
  const handlePieceDrop = useChessStore((s) => s.handlePieceDrop);
  const clearPremove = useChessStore((s) => s.clearPremove);
  const setViewPly = useChessStore((s) => s.setViewPly);
  const goToLobby = useChessStore((s) => s.goToLobby);
  const stopQuickMatch = useChessStore((s) => s.stopQuickMatch);
  const flipBoard = useChessStore((s) => s.flipBoard);
  const undoMove = useChessStore((s) => s.undoMove);
  const requestHint = useChessStore((s) => s.requestHint);
  const toggleMute = useChessStore((s) => s.toggleMute);
  const showToast = useChessStore((s) => s.showToast);

  const [inviteCopied, setInviteCopied] = useState(false);
  const [cursorSquare, setCursorSquare] = useState<Square | null>(null);
  const [draggedFromSquare, setDraggedFromSquare] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Game Review / Analyse state
  const [panelMode, setPanelMode] = useState<SidePanelMode>('play');
  const [reviewResult, setReviewResult] = useState<GameReviewResult | null>(null);
  const [analyzedMoveCount, setAnalyzedMoveCount] = useState<number>(-1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState({ done: 0, total: 0 });
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const reviewTokenRef = useRef(0);

  // Ensure pieces are decoded even if user jumped directly to a game route
  useEffect(() => {
    preloadSalonPieces();
  }, []);

  // Reset transient drag/cursor state when starting a fresh match
  useEffect(() => {
    if (moves.length === 0) {
      setDraggedFromSquare(null);
      setCursorSquare(null);
    }
  }, [moves.length]);

  // Invalidate cached review if game moves change (e.g. new game or more moves played)
  useEffect(() => {
    if (moves.length !== analyzedMoveCount && reviewResult !== null) {
      reviewTokenRef.current += 1;
      setIsAnalyzing(false);
      setIsAutoPlaying(false);
      setReviewResult(null);
      setAnalyzedMoveCount(-1);
      if (moves.length === 0) {
        setPanelMode('play');
      }
    }
  }, [moves.length, analyzedMoveCount, reviewResult]);

  // Stop any running analysis on unmount
  useEffect(() => {
    return () => {
      reviewTokenRef.current += 1;
    };
  }, []);

  const runAnalysis = useCallback(async () => {
    const currentMoves = useChessStore.getState().moves;
    if (currentMoves.length === 0) return;

    const token = ++reviewTokenRef.current;
    setIsAutoPlaying(false);
    setIsAnalyzing(true);
    setAnalyzeProgress({ done: 0, total: currentMoves.length + 1 });

    // Start viewing at the first move once ready
    const result = await analyzeGame({
      moves: currentMoves,
      locale,
      isCancelled: () => reviewTokenRef.current !== token,
      onProgress: (done, total) => {
        if (reviewTokenRef.current === token) {
          setAnalyzeProgress({ done, total });
        }
      },
    });

    if (reviewTokenRef.current !== token || !result) return;
    setReviewResult(result);
    setAnalyzedMoveCount(currentMoves.length);
    setIsAnalyzing(false);
    setViewPly(currentMoves.length > 0 ? 0 : null);
  }, [locale, setViewPly]);

  const handleEnterReview = useCallback(() => {
    if (moves.length === 0) return;
    setPanelMode('review');
    setIsAutoPlaying(false);
    if (!reviewResult || analyzedMoveCount !== moves.length) {
      void runAnalysis();
    } else if (viewPlyIndex === null) {
      setViewPly(0);
    }
  }, [analyzedMoveCount, moves.length, reviewResult, runAnalysis, setViewPly, viewPlyIndex]);

  const handleExitReview = useCallback(() => {
    reviewTokenRef.current += 1;
    setIsAnalyzing(false);
    setIsAutoPlaying(false);
    setPanelMode('play');
    setViewPly(null);
  }, [setViewPly]);

  const handleReviewNext = useCallback(() => {
    if (moves.length === 0) return;
    setIsAutoPlaying(false);
    const current = viewPlyIndex === null ? moves.length - 1 : viewPlyIndex;
    const next = Math.min(moves.length - 1, current + 1);
    setViewPly(next);
  }, [moves.length, setViewPly, viewPlyIndex]);

  // Auto-replay timer in Game Review mode
  useEffect(() => {
    if (!isAutoPlaying || panelMode !== 'review') return;
    const timer = window.setInterval(() => {
      const state = useChessStore.getState();
      const current = state.viewPlyIndex === null ? state.moves.length - 1 : state.viewPlyIndex;
      if (current >= state.moves.length - 1) {
        setIsAutoPlaying(false);
        return;
      }
      state.setViewPly(current + 1);
    }, 1050);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, panelMode]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Keyboard shortcuts & board cursor navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        flipBoard();
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        toggleMute();
        return;
      }
      if (e.key === 'u' || e.key === 'U') {
        if ((mode === 'bot' || mode === 'local') && panelMode === 'play') undoMove();
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        if (mode === 'bot' && panelMode === 'play') void requestHint();
        return;
      }
      if (e.key === 'Escape') {
        clearPremove();
        setCursorSquare(null);
        setDraggedFromSquare(null);
        if (panelMode === 'review') handleExitReview();
        return;
      }

      if (panelMode === 'review' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const state = useChessStore.getState();
        if (e.key === 'ArrowRight') {
          const cur = state.viewPlyIndex === null ? state.moves.length - 1 : state.viewPlyIndex;
          state.setViewPly(Math.min(state.moves.length - 1, cur + 1));
        } else {
          const cur = state.viewPlyIndex === null ? state.moves.length - 1 : state.viewPlyIndex;
          state.setViewPly(Math.max(-1, cur - 1));
        }
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const dir = boardOrientation === 'white' ? 1 : -1;
        setCursorSquare((prev) => {
          const base = prev ?? (boardOrientation === 'white' ? 'e2' : 'e7');
          const { fileIdx, rankIdx } = squareToIndices(base);
          let nextF = fileIdx;
          let nextR = rankIdx;
          if (e.key === 'ArrowUp') nextR += dir;
          if (e.key === 'ArrowDown') nextR -= dir;
          if (e.key === 'ArrowRight') nextF += dir;
          if (e.key === 'ArrowLeft') nextF -= dir;
          return indexToSquare(nextF, nextR);
        });
        return;
      }

      if ((e.key === 'Enter' || e.key === ' ') && cursorSquare && panelMode === 'play') {
        e.preventDefault();
        handleSquareClick(cursorSquare);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    boardOrientation,
    clearPremove,
    cursorSquare,
    flipBoard,
    handleExitReview,
    handleSquareClick,
    mode,
    panelMode,
    requestHint,
    toggleMute,
    undoMove,
  ]);

  const displayedFen = useMemo(() => {
    if (viewPlyIndex === null) return fen;
    if (viewPlyIndex < 0) return START_FEN;
    return moves[viewPlyIndex]?.fenAfter ?? fen;
  }, [fen, moves, viewPlyIndex]);

  const displayedMove = useMemo(() => {
    if (viewPlyIndex === null) return moves[moves.length - 1] ?? null;
    if (viewPlyIndex < 0) return null;
    return moves[viewPlyIndex] ?? null;
  }, [moves, viewPlyIndex]);

  const activePly = viewPlyIndex === null ? moves.length - 1 : viewPlyIndex;
  const activeAnalyzed =
    panelMode === 'review' && reviewResult && activePly >= 0
      ? reviewResult.moves[activePly] ?? null
      : null;

  const boardChess = useMemo(() => new Chess(displayedFen), [displayedFen]);
  const liveChess = useMemo(() => new Chess(fen), [fen]);
  const material = useMemo(() => computeMaterial(displayedFen), [displayedFen]);
  const bot = getBotById(botId);
  const gameOver = isGameOverStatus(status);
  const isOnline = mode === 'online_friend' || mode === 'online_quick';

  const isVictory =
    gameOver &&
    winner !== null &&
    winner !== 'draw' &&
    mode !== 'local' &&
    winner === playerColor;

  // Active piece showing legal moves (clicked OR dragged!)
  const activeOriginSquare =
    panelMode === 'play' && viewPlyIndex === null
      ? draggedFromSquare ?? selectedSquare
      : null;

  // Map of legal destination square -> isCapture (for crisp DOM dots & capture rings)
  const legalTargetMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (!activeOriginSquare || status !== 'playing' || viewPlyIndex !== null || panelMode !== 'play') {
      return map;
    }
    const isMyTurn = mode === 'local' || liveChess.turn() === playerColor;
    if (!isMyTurn) return map;

    const legalMoves = liveChess.moves({ square: activeOriginSquare as Square, verbose: true });
    for (const m of legalMoves) {
      const isCapture = Boolean(liveChess.get(m.to as Square)) || m.flags.includes('e');
      map.set(m.to, isCapture);
    }
    return map;
  }, [activeOriginSquare, liveChess, mode, panelMode, playerColor, status, viewPlyIndex]);

  const checkedKingSquare = useMemo(() => {
    return boardChess.inCheck() ? findKingSquare(boardChess, boardChess.turn()) : null;
  }, [boardChess]);

  const checkmatedKingSquare = useMemo(() => {
    return boardChess.isCheckmate() ? findKingSquare(boardChess, boardChess.turn()) : null;
  }, [boardChess]);

  // Build square highlight styles
  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    // Last move in translucent brass
    if (displayedMove) {
      const isBadMove =
        activeAnalyzed &&
        (activeAnalyzed.classification === 'blunder' || activeAnalyzed.classification === 'mistake');
      styles[displayedMove.from] = {
        backgroundColor: isBadMove ? 'rgba(224, 96, 90, 0.34)' : 'rgba(212, 168, 87, 0.36)',
      };
      styles[displayedMove.to] = {
        backgroundColor: isBadMove ? 'rgba(224, 96, 90, 0.44)' : 'rgba(212, 168, 87, 0.46)',
      };
    }

    // Check square tint
    if (checkedKingSquare) {
      styles[checkedKingSquare] = {
        ...(styles[checkedKingSquare] ?? {}),
        backgroundColor: 'rgba(224, 96, 90, 0.42)',
      };
    }

    // Premove highlight in sage
    if (pendingPremove && viewPlyIndex === null && panelMode === 'play') {
      styles[pendingPremove.from] = {
        backgroundColor: 'rgba(127, 181, 154, 0.34)',
      };
      styles[pendingPremove.to] = {
        backgroundColor: 'rgba(127, 181, 154, 0.48)',
      };
    }

    // Hint square highlights
    if (hint && viewPlyIndex === null && panelMode === 'play') {
      styles[hint.from] = {
        ...(styles[hint.from] ?? {}),
        boxShadow: 'inset 0 0 0 3px rgba(212, 168, 87, 0.9)',
      };
      styles[hint.to] = {
        ...(styles[hint.to] ?? {}),
        backgroundColor: 'rgba(212, 168, 87, 0.4)',
      };
    }

    // Selected / dragged origin square
    if (activeOriginSquare && viewPlyIndex === null && panelMode === 'play') {
      styles[activeOriginSquare] = {
        ...(styles[activeOriginSquare] ?? {}),
        backgroundColor: 'rgba(212, 168, 87, 0.56)',
        boxShadow: 'inset 0 0 0 3px #D4A857',
      };
    }

    // Keyboard focus cursor ring
    if (cursorSquare) {
      styles[cursorSquare] = {
        ...(styles[cursorSquare] ?? {}),
        outline: '3px solid #F2EDE3',
        outlineOffset: '-3px',
      };
    }

    return styles;
  }, [
    activeAnalyzed,
    activeOriginSquare,
    checkedKingSquare,
    cursorSquare,
    displayedMove,
    hint,
    panelMode,
    pendingPremove,
    viewPlyIndex,
  ]);

  // Board arrows: Hint in play mode, Best Move / Blunder arrows in Game Review mode
  const arrows: Arrow[] = useMemo(() => {
    if (panelMode === 'review' && activeAnalyzed) {
      const list: Arrow[] = [];
      const isSuboptimal =
        activeAnalyzed.classification === 'inaccuracy' ||
        activeAnalyzed.classification === 'mistake' ||
        activeAnalyzed.classification === 'blunder';

      if (isSuboptimal && activeAnalyzed.bestMoveUci) {
        const parsed = parseUciMove(activeAnalyzed.bestMoveUci);
        if (parsed && activeAnalyzed.bestMoveUci !== activeAnalyzed.uci) {
          list.push({
            startSquare: parsed.from,
            endSquare: parsed.to,
            color: 'rgba(127, 181, 154, 0.88)',
          });
        }
      }
      if (activeAnalyzed.classification === 'blunder' || activeAnalyzed.classification === 'mistake') {
        list.push({
          startSquare: activeAnalyzed.from,
          endSquare: activeAnalyzed.to,
          color: 'rgba(224, 96, 90, 0.88)',
        });
      }
      return list;
    }

    if (!hint || viewPlyIndex !== null || panelMode !== 'play') return [];
    return [
      {
        startSquare: hint.from,
        endSquare: hint.to,
        color: 'rgba(212, 168, 87, 0.88)',
      },
    ];
  }, [activeAnalyzed, hint, panelMode, viewPlyIndex]);

  // Eval bar values in Review Mode
  const showEvalBar = panelMode === 'review' && reviewResult !== null;
  const evalWhiteCp = activeAnalyzed
    ? activeAnalyzed.evalWhiteCp
    : reviewResult?.startEvalWhiteCp ?? 0;
  const evalMateWhite = activeAnalyzed ? activeAnalyzed.mateWhite : null;
  const evalWhitePct = evalToBarPercent(evalWhiteCp, evalMateWhite);
  const evalLabel = formatEvalWhite(evalWhiteCp, evalMateWhite);

  // --- Searching Screen ---
  if (status === 'searching') {
    return (
      <main className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center overflow-y-auto px-4 text-center">
        <div className="w-full rounded-2xl border border-[#2C3352] bg-[#1A1F33] p-8">
          <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#D4A857]" aria-hidden="true" />
          <h1 className="mt-5 font-display text-2xl font-semibold text-[#F2EDE3]">
            {t(locale, 'onlineQuickTitle')}
          </h1>
          <p className="mt-2 text-sm text-[#9AA0B8]">
            {t(locale, 'searchingText')}{' '}
            <span className="font-semibold text-[#D4A857] tabular-nums">
              {timeControlId === 'unlimited' ? t(locale, 'tcUnlimited') : timeControlId}
            </span>
          </p>
          <button
            type="button"
            onClick={() => void stopQuickMatch()}
            className="mt-6 w-full rounded-xl border border-[#2C3352] bg-[#141828] px-4 py-2.5 text-sm font-medium text-[#F2EDE3] hover:border-[#E0605A] hover:text-[#E0605A] transition-colors cursor-pointer"
          >
            {t(locale, 'cancelSearch')}
          </button>
        </div>
      </main>
    );
  }

  // --- Waiting Room Screen ---
  if (status === 'waiting' && onlineGame) {
    const inviteUrl = buildInviteUrl(onlineGame.room_code);
    const handleCopyInvite = async () => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setInviteCopied(true);
        showToast(t(locale, 'copied'), 'sage');
        setTimeout(() => setInviteCopied(false), 1800);
      } catch {
        showToast(t(locale, 'onlineErrorGeneric'), 'warn');
      }
    };
    const handleShare = async () => {
      if (navigator.share) {
        try {
          await navigator.share({
            title: t(locale, 'appName'),
            text: `${t(locale, 'roomCodeLabel')}: ${onlineGame.room_code}`,
            url: inviteUrl,
          });
          return;
        } catch {
          // User dismissed share sheet
        }
      }
      void handleCopyInvite();
    };

    return (
      <main className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center overflow-y-auto px-4 text-center">
        <div className="w-full rounded-2xl border border-[#2C3352] bg-[#1A1F33] p-8">
          <h1 className="font-display text-2xl font-semibold text-[#F2EDE3]">
            {t(locale, 'waitingRoomTitle')}
          </h1>
          <p className="mt-2 text-sm text-[#9AA0B8]">{t(locale, 'waitingRoomSub')}</p>

          <div className="mt-6 rounded-xl border border-[#D4A857]/40 bg-[#141828] py-4">
            <span className="block text-xs text-[#9AA0B8]">{t(locale, 'roomCodeLabel')}</span>
            <span className="mt-1 block font-display text-3xl font-semibold tracking-[0.2em] text-[#D4A857]">
              {onlineGame.room_code}
            </span>
          </div>

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4A857] px-4 py-2.5 text-sm font-semibold text-[#0F1220] hover:bg-[#E0BE78] transition-colors cursor-pointer"
            >
              {inviteCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{inviteCopied ? t(locale, 'copied') : t(locale, 'copyInvite')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#2C3352] bg-[#222841] px-4 py-2.5 text-sm font-medium text-[#F2EDE3] hover:border-[#D4A857] transition-colors cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>{t(locale, 'shareInvite')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={goToLobby}
            className="mt-5 inline-flex items-center gap-1.5 text-xs text-[#9AA0B8] hover:text-[#F2EDE3] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t(locale, 'leaveRoom')}</span>
          </button>
        </div>
      </main>
    );
  }

  // Player info mapped cleanly to top & bottom based on board orientation
  const topColor: PieceColor = boardOrientation === 'white' ? 'b' : 'w';
  const bottomColor: PieceColor = boardOrientation === 'white' ? 'w' : 'b';

  const getSlotProps = (color: PieceColor) => {
    const isBotSlot = mode === 'bot' && color !== playerColor;
    const isHumanYou = mode !== 'local' && color === playerColor;
    const name = isBotSlot
      ? bot.name
      : isHumanYou
      ? t(locale, 'you')
      : color === 'w'
      ? t(locale, 'playerWhite')
      : t(locale, 'playerBlack');

    const subtitle = isBotSlot ? String(bot.rating) : undefined;
    const captured = color === 'w' ? material.capturedByWhite : material.capturedByBlack;
    const adv = color === 'w' ? material.whiteAdvantage : -material.whiteAdvantage;
    const timeMs = color === 'w' ? whiteTimeMs : blackTimeMs;
    const isActive = status === 'playing' && liveChess.turn() === color;
    const accuracy =
      panelMode === 'review' && reviewResult
        ? color === 'w'
          ? reviewResult.whiteAccuracy
          : reviewResult.blackAccuracy
        : null;

    return {
      name,
      subtitle,
      color,
      botId: isBotSlot ? bot.id : undefined,
      timeMs,
      unlimitedLabel: t(locale, 'unlimitedShort'),
      isActive,
      isThinking: isBotSlot && isBotThinking,
      thinkingLabel: t(locale, 'botThinking'),
      capturedPieces: captured,
      materialAdvantage: adv,
      accuracy,
    };
  };

  const rematchWaiting = Boolean(
    isOnline &&
      onlineGame?.rematch_requested_by &&
      onlineGame.rematch_requested_by === onlineUserId
  );

  const outcomeTitle = (() => {
    if (!gameOver) return '';
    if (winner === 'draw') return t(locale, 'drawTitle');
    if (mode === 'local') {
      return winner === 'w' ? t(locale, 'winnerWhite') : t(locale, 'winnerBlack');
    }
    return winner === playerColor ? t(locale, 'victoryTitle') : t(locale, 'defeatTitle');
  })();

  const outcomeStatusLabel = gameOver
    ? status === 'timeout' && winner === 'draw'
      ? t(locale, 'statusTimeoutDraw')
      : t(locale, getStatusLabelKey(status))
    : '';

  return (
    <main className="mx-auto flex h-full min-h-0 w-full max-w-[1520px] flex-col overflow-hidden p-1.5 sm:p-2">
      <VictorySparks active={isVictory} />

      {/* Screen reader live region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Subtle reconnect banner only when online connection drops */}
      {isOnline && connectionState !== 'connected' && (
        <div className="mb-1 flex shrink-0 items-center justify-center gap-1.5 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] py-1 text-xs font-bold text-[#D4A857]">
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t(locale, 'reconnecting')}</span>
        </div>
      )}

      {/* Maximized Anchored Board + Flush Profile Strips + Docked Move/Review Sidebar */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-stretch lg:justify-center lg:gap-3">
        {/* Left/Center: Large Anchored Board Column */}
        <div className="flex shrink-0 flex-col items-center justify-center lg:min-h-0 lg:flex-1">
          <div
            className={`flex w-full flex-col gap-1 sm:gap-1.5 ${
              showEvalBar
                ? 'max-w-[min(calc(100vw-12px),calc(100dvh-356px))] lg:max-w-[min(calc(100dvh-132px),calc(100vw-376px))] xl:max-w-[min(calc(100dvh-132px),calc(100vw-420px))]'
                : 'max-w-[min(calc(100vw-12px),calc(100dvh-356px))] lg:max-w-[min(calc(100dvh-132px),calc(100vw-376px))] xl:max-w-[min(calc(100dvh-132px),calc(100vw-420px))]'
            }`}
          >
            {/* Flush Top Profile Bar */}
            <div className={showEvalBar ? 'pl-5 sm:pl-6' : ''}>
              <PlayerBar {...getSlotProps(topColor)} placement="top" />
            </div>

            {/* Board Row (optional slim vertical Eval Bar on left + Chessboard) */}
            <div className="flex w-full items-stretch gap-1 sm:gap-1.5">
              {showEvalBar && (
                <div
                  className="relative flex w-4 shrink-0 flex-col overflow-hidden rounded-lg border-[3px] border-[#171A2B] bg-[#1D243B] shadow-[0_3px_0_#171A2B] sm:w-5"
                  aria-label={`Evaluation ${evalLabel}`}
                >
                  {/* Fill reflects board orientation so top player's advantage is at top */}
                  {boardOrientation === 'white' ? (
                    <>
                      <div
                        className="w-full bg-[#1D243B] transition-[height] duration-300"
                        style={{ height: `${100 - evalWhitePct}%` }}
                      />
                      <div
                        className="w-full bg-[#E8DCC4] transition-[height] duration-300"
                        style={{ height: `${evalWhitePct}%` }}
                      />
                    </>
                  ) : (
                    <>
                      <div
                        className="w-full bg-[#E8DCC4] transition-[height] duration-300"
                        style={{ height: `${evalWhitePct}%` }}
                      />
                      <div
                        className="w-full bg-[#1D243B] transition-[height] duration-300"
                        style={{ height: `${100 - evalWhitePct}%` }}
                      />
                    </>
                  )}
                  <span
                    className={`pointer-events-none absolute inset-x-0 text-center text-[8px] font-black leading-none tabular-nums sm:text-[9px] ${
                      (boardOrientation === 'white' ? evalWhitePct >= 50 : evalWhitePct < 50)
                        ? 'bottom-1 text-[#171A2B]'
                        : 'top-1 text-[#E8DCC4]'
                    }`}
                  >
                    {evalLabel.replace('+', '')}
                  </span>
                </div>
              )}

              {/* Board Container (touch-action: none prevents iPad scroll/bounce while dragging) */}
              <div className="salon-board-lock relative aspect-square min-w-0 flex-1 overflow-hidden rounded-xl border-[4px] border-[#171A2B] shadow-[0_4px_0_#171A2B]">
                <Chessboard
                  options={{
                    id: 'salon-main-board',
                    position: displayedFen,
                    boardOrientation,
                    pieces: SALON_PIECES,
                    showNotation: true,
                    showAnimations: !prefersReducedMotion,
                    animationDurationInMs: prefersReducedMotion ? 0 : 180,
                    allowDragging:
                      panelMode === 'play' && status === 'playing' && viewPlyIndex === null,
                    allowDrawingArrows: true,
                    arrows,
                    lightSquareStyle: { backgroundColor: '#E8DCC4' },
                    darkSquareStyle: { backgroundColor: '#5B6B8C' },
                    lightSquareNotationStyle: {
                      color: '#4B5975',
                      fontWeight: 800,
                      fontSize: '11px',
                    },
                    darkSquareNotationStyle: {
                      color: '#E8DCC4',
                      fontWeight: 800,
                      fontSize: '11px',
                    },
                    squareStyles,
                    squareRenderer: ({ square, children }) => {
                      const inCheckKing = checkedKingSquare === square;
                      const isMatedKing = checkmatedKingSquare === square;
                      const legalTarget = legalTargetMap.get(square);
                      const fileIdx = square.charCodeAt(0) - 97;
                      const rankIdx = parseInt(square[1] ?? '1', 10) - 1;
                      const isLightSq = (fileIdx + rankIdx) % 2 === 1;
                      const showReviewBadge = activeAnalyzed?.to === square;

                      // Tip king toward the center so its crown never clips off the board edge
                      const onRightEdge =
                        (boardOrientation === 'white' && fileIdx === 7) ||
                        (boardOrientation === 'black' && fileIdx === 0);
                      const toppleClass = isMatedKing
                        ? onRightEdge
                          ? 'salon-king-toppled-left'
                          : 'salon-king-toppled-right'
                        : '';

                      return (
                        <div
                          className={`salon-square-inner relative h-full w-full ${
                            inCheckKing ? 'salon-check-square' : ''
                          }`}
                          style={squareStyles[square]}
                        >
                          {isMatedKing ? (
                            <div className={`salon-square-inner relative z-10 h-full w-full ${toppleClass}`}>
                              {children}
                            </div>
                          ) : (
                            children
                          )}
                          {legalTarget === false && (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-1/2 left-1/2 z-20 h-[28%] w-[28%] -translate-x-1/2 -translate-y-1/2 rounded-full ${
                                isLightSq ? 'bg-[#171A2B]/32' : 'bg-[#E8DCC4]/52'
                              }`}
                            />
                          )}
                          {legalTarget === true && (
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-[5%] z-20 rounded-full border-[5px] sm:border-[6px] ${
                                isLightSq ? 'border-[#171A2B]/35' : 'border-[#E8DCC4]/60'
                              }`}
                            />
                          )}
                          {showReviewBadge && activeAnalyzed && (
                            <span className="pointer-events-none absolute top-[2px] right-[2px] z-30">
                              <ReviewBadge
                                classification={activeAnalyzed.classification}
                                size={22}
                              />
                            </span>
                          )}
                        </div>
                      );
                    },
                    onSquareClick: ({ square }) => {
                      if (panelMode === 'play') handleSquareClick(square);
                    },
                    onPieceDrag: ({ square }) => {
                      if (panelMode === 'play' && square) setDraggedFromSquare(square);
                    },
                    onPieceDragCancel: () => setDraggedFromSquare(null),
                    onPieceDrop: ({ sourceSquare, targetSquare }) => {
                      setDraggedFromSquare(null);
                      if (panelMode !== 'play' || !targetSquare) return false;
                      return handlePieceDrop(sourceSquare, targetSquare);
                    },
                    onSquareRightClick: () => clearPremove(),
                  }}
                />
              </div>
            </div>

            {/* Flush Bottom Profile Bar */}
            <div className={showEvalBar ? 'pl-5 sm:pl-6' : ''}>
              <PlayerBar {...getSlotProps(bottomColor)} placement="bottom" />
            </div>
          </div>
        </div>

        {/* Right / Bottom: Docked Full-Height Moves + Game Review Sidebar */}
        <div className="flex min-h-0 flex-1 flex-col lg:w-[340px] lg:flex-none lg:shrink-0 xl:w-[380px]">
          <MovePanel
            panelMode={panelMode}
            onEnterReview={handleEnterReview}
            onExitReview={handleExitReview}
            onReanalyze={() => void runAnalysis()}
            reviewResult={reviewResult}
            isAnalyzing={isAnalyzing}
            analyzeProgress={analyzeProgress}
            isAutoPlaying={isAutoPlaying}
            onToggleAutoPlay={() => setIsAutoPlaying((prev) => !prev)}
            onReviewNext={handleReviewNext}
            outcomeTitle={outcomeTitle}
            outcomeStatusLabel={outcomeStatusLabel}
            isVictory={isVictory}
            rematchWaiting={rematchWaiting}
          />
        </div>
      </div>

      <PromotionDialog />
    </main>
  );
}
