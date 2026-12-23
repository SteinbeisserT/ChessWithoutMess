import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Flag,
  Handshake,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Repeat2,
  RotateCcw,
  RotateCw,
  SearchCheck,
  Volume2,
  VolumeX,
  X,
  Check,
} from 'lucide-react';
import { isGameOverStatus, pairMoves } from '../lib/chessUtils';
import {
  formatEvalWhite,
  getCoachComment,
  type GameReviewResult,
} from '../lib/gameReview';
import { t } from '../lib/i18n';
import { useChessStore } from '../store/useChessStore';
import { TIME_CONTROLS } from '../types/chess';
import { EvalGraph } from './EvalGraph';
import { ReviewBadge } from './ReviewBadge';

export type SidePanelMode = 'play' | 'review';

interface MovePanelProps {
  panelMode: SidePanelMode;
  onEnterReview: () => void;
  onExitReview: () => void;
  onReanalyze: () => void;
  reviewResult: GameReviewResult | null;
  isAnalyzing: boolean;
  analyzeProgress: { done: number; total: number };
  isAutoPlaying: boolean;
  onToggleAutoPlay: () => void;
  onReviewNext: () => void;
  outcomeTitle?: string;
  outcomeStatusLabel?: string;
  isVictory?: boolean;
  rematchWaiting?: boolean;
}

export function MovePanel({
  panelMode,
  onEnterReview,
  onExitReview,
  onReanalyze,
  reviewResult,
  isAnalyzing,
  analyzeProgress,
  isAutoPlaying,
  onToggleAutoPlay,
  onReviewNext,
  outcomeTitle = '',
  outcomeStatusLabel = '',
  isVictory = false,
  rematchWaiting = false,
}: MovePanelProps) {
  const locale = useChessStore((s) => s.locale);
  const mode = useChessStore((s) => s.mode);
  const timeControlId = useChessStore((s) => s.timeControlId);
  const moves = useChessStore((s) => s.moves);
  const status = useChessStore((s) => s.status);
  const winner = useChessStore((s) => s.winner);
  const viewPlyIndex = useChessStore((s) => s.viewPlyIndex);
  const isHintLoading = useChessStore((s) => s.isHintLoading);
  const isBotThinking = useChessStore((s) => s.isBotThinking);
  const drawOffer = useChessStore((s) => s.drawOffer);
  const playerColor = useChessStore((s) => s.playerColor);
  const confirmResignOpen = useChessStore((s) => s.confirmResignOpen);
  const pendingPremove = useChessStore((s) => s.pendingPremove);
  const muted = useChessStore((s) => s.muted);
  const onlineGame = useChessStore((s) => s.onlineGame);

  const setViewPly = useChessStore((s) => s.setViewPly);
  const stepHistory = useChessStore((s) => s.stepHistory);
  const flipBoard = useChessStore((s) => s.flipBoard);
  const undoMove = useChessStore((s) => s.undoMove);
  const requestHint = useChessStore((s) => s.requestHint);
  const offerDraw = useChessStore((s) => s.offerDraw);
  const respondDraw = useChessStore((s) => s.respondDraw);
  const openResignConfirm = useChessStore((s) => s.openResignConfirm);
  const closeResignConfirm = useChessStore((s) => s.closeResignConfirm);
  const confirmResign = useChessStore((s) => s.confirmResign);
  const requestRematch = useChessStore((s) => s.requestRematch);
  const goToLobby = useChessStore((s) => s.goToLobby);
  const getCurrentPgn = useChessStore((s) => s.getCurrentPgn);
  const toggleMute = useChessStore((s) => s.toggleMute);
  const setLocale = useChessStore((s) => s.setLocale);
  const clearPremove = useChessStore((s) => s.clearPremove);
  const showToast = useChessStore((s) => s.showToast);

  const [pgnCopied, setPgnCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);

  const isOnline = mode === 'online_friend' || mode === 'online_quick';
  const gameOver = isGameOverStatus(status);
  const paired = pairMoves(moves);
  const activePly = viewPlyIndex === null ? moves.length - 1 : viewPlyIndex;
  const activeAnalyzed =
    reviewResult && activePly >= 0 ? reviewResult.moves[activePly] ?? null : null;

  useEffect(() => {
    if (panelMode === 'play' && viewPlyIndex === null && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    } else if (activeMoveRef.current) {
      activeMoveRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [moves.length, viewPlyIndex, panelMode, activePly]);

  const handleCopyPgn = async () => {
    const pgn = getCurrentPgn();
    try {
      await navigator.clipboard.writeText(pgn);
      setPgnCopied(true);
      showToast(t(locale, 'pgnCopied'), 'sage');
      setTimeout(() => setPgnCopied(false), 1800);
    } catch {
      showToast(t(locale, 'onlineErrorGeneric'), 'warn');
    }
  };

  const handleDownloadPgn = () => {
    const pgn = getCurrentPgn();
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mitternachts-salon-${new Date().toISOString().slice(0, 10)}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const incomingDrawOffer =
    drawOffer &&
    !gameOver &&
    (mode === 'local' || drawOffer.offeredBy !== playerColor);

  const progressPct =
    analyzeProgress.total > 0
      ? Math.round((analyzeProgress.done / analyzeProgress.total) * 100)
      : 0;

  return (
    <aside className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border-[4px] border-[#171A2B] bg-[#1A1F33] shadow-[0_6px_0_#171A2B]">
      {/* Slim Docked Panel Top Bar (replaces external page header for max board size!) */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b-[3px] border-[#171A2B] bg-[#141828] px-2.5">
        <button
          type="button"
          onClick={panelMode === 'review' ? onExitReview : goToLobby}
          title={t(locale, panelMode === 'review' ? 'reviewBackToGame' : 'returnToLobby')}
          aria-label={t(locale, panelMode === 'review' ? 'reviewBackToGame' : 'returnToLobby')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] text-[#E8DCC4] hover:border-[#D4A857] hover:text-[#D4A857] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          {panelMode === 'review' ? (
            <>
              <SearchCheck className="h-4 w-4 shrink-0 text-[#7FB59A]" aria-hidden="true" />
              <span className="truncate font-display text-sm font-black text-[#E8DCC4] sm:text-base">
                {t(locale, 'reviewTitle')}
              </span>
            </>
          ) : (
            <span className="truncate font-display text-sm font-black text-[#E8DCC4]">
              {onlineGame
                ? onlineGame.room_code
                : timeControlId === 'unlimited'
                ? t(locale, 'appName')
                : `${timeControlId} · ${t(locale, TIME_CONTROLS[timeControlId].labelKey)}`}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {panelMode === 'review' ? (
            <button
              type="button"
              disabled={isAnalyzing || moves.length === 0}
              onClick={onReanalyze}
              title={t(locale, 'reviewReanalyze')}
              aria-label={t(locale, 'reviewReanalyze')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] text-[#9AA0B8] hover:border-[#D4A857] hover:text-[#E8DCC4] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isAnalyzing ? 'animate-spin text-[#D4A857]' : ''}`} />
            </button>
          ) : (
            <button
              type="button"
              disabled={moves.length === 0}
              onClick={onEnterReview}
              title={t(locale, 'reviewTitle')}
              aria-label={t(locale, 'reviewTitle')}
              className="flex h-8 items-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 text-[11px] font-bold text-[#7FB59A] hover:border-[#7FB59A] hover:bg-[#222841] disabled:opacity-35 transition-colors cursor-pointer"
            >
              <SearchCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t(locale, 'reviewStart')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={t(locale, muted ? 'unmuteSound' : 'muteSound')}
            title={t(locale, muted ? 'unmuteSound' : 'muteSound')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] text-[#9AA0B8] hover:border-[#D4A857] hover:text-[#E8DCC4] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setLocale(locale === 'de' ? 'en' : 'de')}
            aria-label={t(locale, 'switchLangLabel')}
            title={t(locale, 'switchLangLabel')}
            className="flex h-8 items-center justify-center rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-1.5 text-[10px] font-black tracking-wider text-[#E8DCC4] hover:border-[#D4A857] transition-colors cursor-pointer"
          >
            {locale === 'de' ? 'EN' : 'DE'}
          </button>
        </div>
      </div>

      {/* GAME REVIEW HEADER: Coach Bubble + Next Button (modeled after screenshot) */}
      {panelMode === 'review' && (
        <div className="shrink-0 space-y-2 border-b-[3px] border-[#171A2B] bg-[#161B2E] p-2.5 sm:p-3">
          {isAnalyzing ? (
            <div className="rounded-xl border-[3px] border-[#171A2B] bg-[#E8DCC4] p-3 text-[#171A2B] shadow-[0_3px_0_#171A2B]">
              <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-4 w-4 animate-spin text-[#5B6B8C]" aria-hidden="true" />
                  <span>{t(locale, 'reviewAnalyzing')}</span>
                </span>
                <span className="tabular-nums">{progressPct}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border-[2px] border-[#171A2B] bg-[#1A1F33]/15">
                <div
                  className="h-full bg-[#7FB59A] transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Cream Coach Explanation Card with dark Eval badge on the right */}
              <div className="flex items-center justify-between gap-2 rounded-xl border-[3px] border-[#171A2B] bg-[#E8DCC4] px-3 py-2 text-[#171A2B] shadow-[0_3px_0_#171A2B]">
                <div className="flex min-w-0 items-center gap-2">
                  {activeAnalyzed ? (
                    <ReviewBadge classification={activeAnalyzed.classification} size={24} />
                  ) : (
                    <ReviewBadge classification="book" size={24} />
                  )}
                  <p className="min-w-0 text-xs font-bold leading-snug sm:text-[13px]">
                    {moves.length === 0
                      ? t(locale, 'reviewNoMoves')
                      : activeAnalyzed
                      ? getCoachComment(activeAnalyzed, locale)
                      : t(locale, 'reviewStartPos')}
                  </p>
                </div>

                {reviewResult && (
                  <span className="shrink-0 rounded-md bg-[#171A2B] px-2 py-1 text-xs font-black tabular-nums text-[#E8DCC4]">
                    {activeAnalyzed
                      ? formatEvalWhite(activeAnalyzed.evalWhiteCp, activeAnalyzed.mateWhite)
                      : formatEvalWhite(reviewResult.startEvalWhiteCp, null)}
                  </span>
                )}
              </div>

              {/* Big tactile Sage "Weiter / Next" button matching screenshot */}
              <button
                type="button"
                disabled={moves.length === 0 || (activePly >= moves.length - 1 && viewPlyIndex === null)}
                onClick={onReviewNext}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border-[3px] border-[#171A2B] bg-[#7FB59A] text-sm font-black text-[#171A2B] shadow-[0_4px_0_#4F7E67] hover:bg-[#90C4AA] active:translate-y-[3px] active:shadow-[0_1px_0_#4F7E67] disabled:opacity-45 disabled:active:translate-y-0 transition-all cursor-pointer"
              >
                <span>{t(locale, 'reviewNext')}</span>
                <ChevronRight className="h-4 w-4 stroke-[3]" aria-hidden="true" />
              </button>

              {/* Compact Lichess Accuracy, ACPL & Judgment Summary */}
              {reviewResult && (
                <div className="space-y-1.5 text-[11px] font-bold">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9AA0B8]">
                      {t(locale, 'reviewAccuracy')} · {t(locale, 'reviewAcpl')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border-[2px] border-[#171A2B] bg-[#E8DCC4] px-2 py-0.5 tabular-nums text-[#171A2B]">
                        {reviewResult.whiteAccuracy.toFixed(1)}% · {reviewResult.whiteAcpl}
                      </span>
                      <span className="rounded-md border-[2px] border-[#171A2B] bg-[#2B3554] px-2 py-0.5 tabular-nums text-[#F2EDE3]">
                        {reviewResult.blackAccuracy.toFixed(1)}% · {reviewResult.blackAcpl}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#9AA0B8] tabular-nums">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <ReviewBadge classification="inaccuracy" size={14} />
                        {reviewResult.counts.w.inaccuracy}/{reviewResult.counts.b.inaccuracy}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ReviewBadge classification="mistake" size={14} />
                        {reviewResult.counts.w.mistake}/{reviewResult.counts.b.mistake}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ReviewBadge classification="blunder" size={14} />
                        {reviewResult.counts.w.blunder}/{reviewResult.counts.b.blunder}
                      </span>
                    </div>
                    <span>{locale === 'en' ? 'W / B' : 'W / S'}</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Play Mode: Compact Game Over Card or Status Bar */}
      {panelMode === 'play' && gameOver && (
        <div
          className={`shrink-0 border-b-[3px] border-[#171A2B] p-2.5 sm:p-3 ${
            winner === 'draw'
              ? 'bg-[#20263D]'
              : isVictory
              ? 'bg-[#2A2932]'
              : 'bg-[#251E2E]'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              className={`font-display text-lg font-black sm:text-xl ${
                isVictory ? 'text-[#D4A857]' : 'text-[#F2EDE3]'
              }`}
            >
              {outcomeTitle}
            </h2>
            <span className="text-[11px] font-bold text-[#9AA0B8]">{outcomeStatusLabel}</span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {moves.length > 0 && (
              <button
                type="button"
                onClick={onEnterReview}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border-[3px] border-[#171A2B] bg-[#7FB59A] px-3 py-1.5 text-xs font-black text-[#171A2B] shadow-[0_3px_0_#4F7E67] hover:bg-[#90C4AA] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer whitespace-nowrap"
              >
                <SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t(locale, 'reviewTitle')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={rematchWaiting}
              onClick={() => void requestRematch()}
              className="cartoon-btn cartoon-btn-brass flex flex-1 items-center justify-center gap-1 rounded-xl! border-[3px]! px-3 py-1.5 text-xs shadow-[0_3px_0_#9C7834]! whitespace-nowrap"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{rematchWaiting ? t(locale, 'rematchWaiting') : t(locale, 'rematch')}</span>
            </button>
            <button
              type="button"
              onClick={goToLobby}
              className="cartoon-btn cartoon-btn-dark rounded-xl! border-[3px]! px-3 py-1.5 text-xs shadow-[0_3px_0_#171A2B]! whitespace-nowrap"
            >
              {t(locale, 'newGame')}
            </button>
          </div>
        </div>
      )}

      {panelMode === 'play' && !gameOver && (pendingPremove || viewPlyIndex !== null) && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b-[2px] border-[#171A2B] bg-[#14192B] px-3 py-1.5 text-xs">
          {pendingPremove ? (
            <button
              type="button"
              onClick={clearPremove}
              className="inline-flex items-center gap-1 font-bold text-[#7FB59A] hover:text-[#F2EDE3] cursor-pointer"
            >
              <span>
                {t(locale, 'premoveQueued')}: {pendingPremove.from}→{pendingPremove.to}
              </span>
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="font-semibold text-[#9AA0B8]">{t(locale, 'reviewingHistory')}</span>
          )}
          {viewPlyIndex !== null && (
            <button
              type="button"
              onClick={() => setViewPly(null)}
              className="font-bold text-[#D4A857] hover:text-[#F2EDE3] cursor-pointer"
            >
              {t(locale, 'backToLive')} →
            </button>
          )}
        </div>
      )}

      {/* Scrollable Move Table (alternating rows + inline review badges!) */}
      <div
        ref={scrollRef}
        className="salon-scroll min-h-[54px] flex-1 overflow-y-auto overscroll-contain px-2 py-1.5"
      >
        {paired.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-[#9AA0B8]">
            {t(locale, 'noMovesYet')}
          </p>
        ) : (
          <ol className="space-y-0.5 text-[13px]">
            {paired.map((row, rowIdx) => {
              const whiteActive = activePly === row.white.index;
              const blackActive = row.black ? activePly === row.black.index : false;
              const whiteEval = reviewResult?.moves[row.white.index];
              const blackEval = row.black ? reviewResult?.moves[row.black.index] : undefined;

              return (
                <li
                  key={row.moveNumber}
                  className={`grid grid-cols-[2rem_1fr_1fr] items-center gap-1 rounded-md px-1 ${
                    rowIdx % 2 === 1 ? 'bg-[#14192B]/65' : ''
                  }`}
                >
                  <span className="select-none pr-1.5 text-right text-[11px] font-semibold tabular-nums text-[#9AA0B8]/70">
                    {row.moveNumber}.
                  </span>

                  <button
                    ref={whiteActive ? activeMoveRef : undefined}
                    type="button"
                    onClick={() =>
                      setViewPly(
                        panelMode === 'review'
                          ? row.white.index
                          : row.white.index === moves.length - 1
                          ? null
                          : row.white.index
                      )
                    }
                    className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-bold tabular-nums transition-colors cursor-pointer ${
                      whiteActive
                        ? 'bg-[#D4A857]/25 text-[#E8DCC4] ring-1 ring-[#D4A857]/60'
                        : 'text-[#F2EDE3] hover:bg-[#252C48]'
                    }`}
                  >
                    {whiteEval && (
                      <ReviewBadge classification={whiteEval.classification} size={15} />
                    )}
                    <span className="truncate">{row.white.san}</span>
                  </button>

                  {row.black ? (
                    <button
                      ref={blackActive ? activeMoveRef : undefined}
                      type="button"
                      onClick={() =>
                        setViewPly(
                          panelMode === 'review'
                            ? row.black!.index
                            : row.black!.index === moves.length - 1
                            ? null
                            : row.black!.index
                        )
                      }
                      className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-bold tabular-nums transition-colors cursor-pointer ${
                        blackActive
                          ? 'bg-[#D4A857]/25 text-[#E8DCC4] ring-1 ring-[#D4A857]/60'
                          : 'text-[#F2EDE3] hover:bg-[#252C48]'
                      }`}
                    >
                      {blackEval && (
                        <ReviewBadge classification={blackEval.classification} size={15} />
                      )}
                      <span className="truncate">{row.black.san}</span>
                    </button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Interactive SVG Evaluation Graph in Review Mode */}
      {panelMode === 'review' && reviewResult && !isAnalyzing && moves.length > 0 && (
        <div className="shrink-0 px-2 pb-1.5">
          <EvalGraph
            startEvalWhiteCp={reviewResult.startEvalWhiteCp}
            moves={reviewResult.moves}
            activePly={activePly}
            onSelectPly={(ply) => setViewPly(ply)}
          />
        </div>
      )}

      {/* History Step & Auto-Replay Controls */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-t-[2px] border-[#171A2B] bg-[#141828] px-2 py-1.5">
        <button
          type="button"
          disabled={moves.length === 0 || activePly < 0}
          onClick={() => stepHistory('first')}
          aria-label={t(locale, 'firstMove')}
          className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#1A1F33] text-[#E8DCC4] hover:bg-[#262E4B] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ChevronFirst className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={moves.length === 0 || activePly < 0}
          onClick={() => stepHistory(-1)}
          aria-label={t(locale, 'prevMove')}
          className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#1A1F33] text-[#E8DCC4] hover:bg-[#262E4B] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {panelMode === 'review' ? (
          <button
            type="button"
            disabled={moves.length === 0}
            onClick={onToggleAutoPlay}
            aria-label={t(locale, isAutoPlaying ? 'reviewPause' : 'reviewAutoPlay')}
            title={t(locale, isAutoPlaying ? 'reviewPause' : 'reviewAutoPlay')}
            className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#2B3554] text-[#E8DCC4] hover:bg-[#3A476E] disabled:opacity-30 transition-colors cursor-pointer"
          >
            {isAutoPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
          </button>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={moves.length === 0}
              onClick={() => void handleCopyPgn()}
              title={t(locale, 'copyPgn')}
              aria-label={t(locale, 'copyPgn')}
              className="flex h-8 items-center gap-1 rounded-lg bg-[#1A1F33] px-2 text-[11px] font-bold text-[#9AA0B8] hover:bg-[#262E4B] hover:text-[#E8DCC4] disabled:opacity-30 transition-colors cursor-pointer"
            >
              {pgnCopied ? <Check className="h-3.5 w-3.5 text-[#7FB59A]" /> : <Copy className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{t(locale, 'exportPgn')}</span>
            </button>
            <button
              type="button"
              disabled={moves.length === 0}
              onClick={handleDownloadPgn}
              title={t(locale, 'downloadPgn')}
              aria-label={t(locale, 'downloadPgn')}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1A1F33] text-[#9AA0B8] hover:bg-[#262E4B] hover:text-[#E8DCC4] disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={moves.length === 0 || viewPlyIndex === null || activePly >= moves.length - 1}
          onClick={() => stepHistory(1)}
          aria-label={t(locale, 'nextMove')}
          className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#1A1F33] text-[#E8DCC4] hover:bg-[#262E4B] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={moves.length === 0 || viewPlyIndex === null}
          onClick={() => stepHistory('last')}
          aria-label={t(locale, 'lastMove')}
          className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#1A1F33] text-[#E8DCC4] hover:bg-[#262E4B] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ChevronLast className="h-4 w-4" />
        </button>
      </div>

      {/* Incoming Draw Offer */}
      {panelMode === 'play' && incomingDrawOffer && (
        <div className="shrink-0 border-t border-[#D4A857]/40 bg-[#D4A857]/12 px-3 py-2">
          <p className="text-xs font-bold text-[#F2EDE3]">
            {t(locale, 'drawOfferedByOpponent')}
          </p>
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              onClick={() => void respondDraw(true)}
              className="flex-1 rounded-lg bg-[#7FB59A] px-3 py-1.5 text-xs font-bold text-[#171A2B] hover:bg-[#93C4AB] cursor-pointer"
            >
              {t(locale, 'accept')}
            </button>
            <button
              type="button"
              onClick={() => void respondDraw(false)}
              className="flex-1 rounded-lg border border-[#2C3352] bg-[#141828] px-3 py-1.5 text-xs font-bold text-[#F2EDE3] cursor-pointer"
            >
              {t(locale, 'decline')}
            </button>
          </div>
        </div>
      )}

      {/* Resign Confirmation */}
      {panelMode === 'play' && confirmResignOpen && !gameOver && (
        <div className="shrink-0 border-t border-[#E0605A]/45 bg-[#E0605A]/15 px-3 py-2">
          <p className="text-xs font-bold text-[#F2EDE3]">{t(locale, 'confirmResign')}</p>
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              onClick={() => void confirmResign()}
              className="flex-1 rounded-lg bg-[#E0605A] px-3 py-1.5 text-xs font-bold text-[#171A2B] hover:bg-[#E77873] cursor-pointer"
            >
              {t(locale, 'resign')}
            </button>
            <button
              type="button"
              onClick={closeResignConfirm}
              className="flex-1 rounded-lg border border-[#2C3352] bg-[#141828] px-3 py-1.5 text-xs font-bold text-[#F2EDE3] cursor-pointer"
            >
              {t(locale, 'cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Play Mode Action Controls */}
      {panelMode === 'play' && (
        <div className="flex shrink-0 flex-wrap gap-1 border-t-[2px] border-[#171A2B] bg-[#141828] p-2">
          {!isOnline && (
            <button
              type="button"
              disabled={moves.length === 0 || gameOver}
              onClick={undoMove}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#F2EDE3] hover:border-[#D4A857]/60 disabled:opacity-35 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t(locale, 'undo')}</span>
            </button>
          )}

          {mode === 'bot' && (
            <button
              type="button"
              disabled={gameOver || isHintLoading || isBotThinking}
              onClick={() => void requestHint()}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#D4A857] hover:border-[#D4A857] disabled:opacity-35 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isHintLoading ? '…' : t(locale, 'hint')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={flipBoard}
            className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#F2EDE3] hover:border-[#D4A857]/60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t(locale, 'flipBoard')}</span>
          </button>

          {!gameOver && !isOnline && moves.length < 2 && (
            <button
              type="button"
              onClick={goToLobby}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#9AA0B8] hover:border-[#E0605A] hover:text-[#E0605A] transition-colors whitespace-nowrap cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t(locale, 'abort')}</span>
            </button>
          )}

          {!gameOver && (isOnline || moves.length >= 2) && (
            <>
              <button
                type="button"
                disabled={isOnline && Boolean(drawOffer?.offeredBy === playerColor)}
                onClick={() => void offerDraw()}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#F2EDE3] hover:border-[#7FB59A] hover:text-[#7FB59A] disabled:opacity-35 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Handshake className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t(locale, 'offerDraw')}</span>
              </button>
              <button
                type="button"
                onClick={openResignConfirm}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg border-[2px] border-[#171A2B] bg-[#1A1F33] px-2 py-1.5 text-[11px] font-bold text-[#E0605A] hover:border-[#E0605A] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t(locale, 'resign')}</span>
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
