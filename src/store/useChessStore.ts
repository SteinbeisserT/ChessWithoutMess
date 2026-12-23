import { Chess, type Square } from 'chess.js';
import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getBotById } from '../lib/bots';
import { selectBotMove, shouldBotAcceptDraw } from '../lib/botPolicy';
import {
  buildPgn,
  evaluateGameStatus,
  isGameOverStatus,
  isPromotionMove,
  isValidPremove,
  parseUciMove,
  resolveTimeoutWinner,
} from '../lib/chessUtils';
import { searchFallbackCandidates } from '../lib/fallbackEngine';
import { t, type TranslationKey } from '../lib/i18n';
import { navigateHash } from '../lib/router';
import { playChessSound } from '../lib/sound';
import { stockfishEngine } from '../lib/stockfishEngine';
import {
  loadLastOnlineGameId,
  loadLocalGame,
  loadPrefs,
  saveLastOnlineGameId,
  saveLocalGame,
  savePrefs,
} from '../lib/storage';
import {
  cancelQuickMatch,
  claimOnlineTimeout,
  createOnlineRoom,
  ensureAnonymousSession,
  fetchOnlineGame,
  isSupabaseConfigured,
  joinOnlineRoom,
  offerOnlineDraw,
  quickMatchOnline,
  requestOnlineRematch,
  resignOnlineGame,
  respondOnlineDraw,
  submitOnlineMove,
  subscribeToGame,
  subscribeToMatchmaking,
} from '../lib/supabaseClient';
import {
  TIME_CONTROLS,
  type AppView,
  type BotId,
  type ColorChoice,
  type DrawOfferState,
  type GameMode,
  type GameStatus,
  type HintMove,
  type Locale,
  type MoveRecord,
  type OnlineGameRecord,
  type PendingPremove,
  type PendingPromotion,
  type PieceColor,
  type PromotionPiece,
  type TimeControlId,
} from '../types/chess';

const START_FEN = new Chess().fen();

function parseMovesFromPgn(pgn: string): MoveRecord[] {
  if (!pgn || !pgn.trim()) return [];
  try {
    const temp = new Chess();
    temp.loadPgn(pgn);
    const verbose = temp.history({ verbose: true });
    const replay = new Chess();
    return verbose.map((m, idx) => {
      const applied = replay.move({ from: m.from, to: m.to, promotion: m.promotion });
      return {
        index: idx,
        san: applied.san,
        uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
        from: applied.from,
        to: applied.to,
        promotion: applied.promotion as PromotionPiece | undefined,
        color: applied.color,
        captured: applied.captured,
        fenAfter: replay.fen(),
        timestamp: Date.now(),
      };
    });
  } catch {
    return [];
  }
}

function mapOnlineStatus(record: OnlineGameRecord): GameStatus {
  switch (record.status) {
    case 'waiting':
      return 'waiting';
    case 'playing':
      return 'playing';
    case 'checkmate':
      return 'checkmate';
    case 'stalemate':
      return 'stalemate';
    case 'draw_threefold':
      return 'draw_threefold';
    case 'draw_fifty':
      return 'draw_fifty';
    case 'draw_insufficient':
      return 'draw_insufficient';
    case 'draw_agreement':
      return 'draw_agreement';
    case 'resigned':
      return 'resigned';
    case 'timeout':
      return 'timeout';
    default:
      return 'playing';
  }
}

let activeBotToken = 0;
let gameChannel: RealtimeChannel | null = null;
let matchmakingChannel: RealtimeChannel | null = null;
let clockInterval: ReturnType<typeof setInterval> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let lastOnlineTimeoutClaim = 0;

function stopRealtimeChannels() {
  if (gameChannel) {
    void gameChannel.unsubscribe();
    gameChannel = null;
  }
  if (matchmakingChannel) {
    void matchmakingChannel.unsubscribe();
    matchmakingChannel = null;
  }
}

function getEffectiveOnlineClocks(record: OnlineGameRecord): {
  whiteMs: number | null;
  blackMs: number | null;
} {
  let whiteMs = record.white_time_ms;
  let blackMs = record.black_time_ms;
  if (record.status === 'playing' && record.last_move_at) {
    const elapsed = Math.max(0, Date.now() - new Date(record.last_move_at).getTime());
    if (record.turn === 'w' && whiteMs !== null) {
      whiteMs = Math.max(0, whiteMs - elapsed);
    } else if (record.turn === 'b' && blackMs !== null) {
      blackMs = Math.max(0, blackMs - elapsed);
    }
  }
  return { whiteMs, blackMs };
}

interface ChessStore {
  // UI & Preferences
  view: AppView;
  locale: Locale;
  muted: boolean;
  toast: { text: string; tone: 'neutral' | 'warn' | 'sage' } | null;
  announcement: string;

  // Lobby Setup
  selectedMode: GameMode;
  selectedBotId: BotId;
  selectedColorChoice: ColorChoice;
  selectedTimeControl: TimeControlId;
  autoFlipLocal: boolean;

  // Active Match State
  mode: GameMode;
  botId: BotId;
  playerColor: PieceColor;
  boardOrientation: 'white' | 'black';
  timeControlId: TimeControlId;
  fen: string;
  moves: MoveRecord[];
  viewPlyIndex: number | null; // null = live position, -1 = start pos, 0..n-1 = after ply i
  status: GameStatus;
  winner: PieceColor | 'draw' | null;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  lastTickAt: number | null;
  drawOffer: DrawOfferState | null;
  isBotThinking: boolean;
  isHintLoading: boolean;
  hint: HintMove | null;
  selectedSquare: string | null;
  pendingPremove: PendingPremove | null;
  pendingPromotion: PendingPromotion | null;
  confirmResignOpen: boolean;

  // Online State
  onlineConfigured: boolean;
  onlineUserId: string | null;
  onlineGame: OnlineGameRecord | null;
  onlineBusy: boolean;
  onlineError: string | null;
  connectionState: 'connected' | 'reconnecting' | 'disconnected';
  hasResumableLocal: boolean;

  // Actions
  bootstrap: () => void;
  setLocale: (locale: Locale) => void;
  toggleMute: () => void;
  showToast: (text: string, tone?: 'neutral' | 'warn' | 'sage') => void;
  clearToast: () => void;
  setSelectedMode: (mode: GameMode) => void;
  setSelectedBotId: (botId: BotId) => void;
  setSelectedColorChoice: (choice: ColorChoice) => void;
  setSelectedTimeControl: (tc: TimeControlId) => void;
  setAutoFlipLocal: (val: boolean) => void;

  goToLobby: () => void;
  resumeSavedLocal: () => void;
  startLocalGame: () => void;
  startBotGame: () => void;
  restartSameSetup: () => void;

  // Online actions
  createFriendRoom: () => Promise<void>;
  joinFriendRoom: (code: string) => Promise<void>;
  startQuickMatch: () => Promise<void>;
  stopQuickMatch: () => Promise<void>;
  openOnlineGame: (gameId: string) => Promise<void>;
  applyOnlineSnapshot: (record: OnlineGameRecord) => void;

  // Gameplay actions
  handleSquareClick: (square: string) => void;
  handlePieceDrop: (from: string, to: string) => boolean;
  commitMove: (from: string, to: string, promotion?: PromotionPiece) => boolean;
  choosePromotion: (piece: PromotionPiece) => void;
  cancelPromotion: () => void;
  clearPremove: () => void;
  flipBoard: () => void;
  undoMove: () => void;
  requestHint: () => Promise<void>;
  clearHint: () => void;
  offerDraw: () => Promise<void>;
  respondDraw: (accept: boolean) => Promise<void>;
  openResignConfirm: () => void;
  closeResignConfirm: () => void;
  confirmResign: () => Promise<void>;
  requestRematch: () => Promise<void>;
  setViewPly: (ply: number | null) => void;
  stepHistory: (delta: number | 'first' | 'last') => void;
  getCurrentPgn: () => string;
  getPlayerDisplayNames: () => { white: string; black: string };
  tickClock: () => void;
}

const initialPrefs = typeof window !== 'undefined' ? loadPrefs() : { locale: 'de' as Locale, muted: false };

export const useChessStore = create<ChessStore>((set, get) => {
  const persistLocalIfNeeded = () => {
    const state = get();
    if (state.mode !== 'bot' && state.mode !== 'local') return;
    if (state.status === 'idle') return;
    saveLocalGame({
      mode: state.mode,
      botId: state.botId,
      playerColor: state.playerColor,
      timeControlId: state.timeControlId,
      autoFlipLocal: state.autoFlipLocal,
      fen: state.fen,
      moves: state.moves,
      status: state.status,
      winner: state.winner,
      whiteTimeMs: state.whiteTimeMs,
      blackTimeMs: state.blackTimeMs,
      lastTickAt: state.lastTickAt,
      drawOffer: state.drawOffer,
      boardOrientation: state.boardOrientation,
      savedAt: Date.now(),
    });
    set({ hasResumableLocal: !isGameOverStatus(state.status) && state.moves.length > 0 });
  };

  const startClockLoop = () => {
    if (clockInterval) return;
    clockInterval = setInterval(() => {
      get().tickClock();
    }, 100);
  };

  const playSoundForMove = (move: { flags: string; san: string; captured?: string }, nextStatus: GameStatus) => {
    const { muted } = get();
    if (isGameOverStatus(nextStatus)) {
      playChessSound('end', muted);
    } else if (move.san.includes('+')) {
      playChessSound('check', muted);
    } else if (move.flags.includes('k') || move.flags.includes('q')) {
      playChessSound('castle', muted);
    } else if (move.captured || move.flags.includes('e')) {
      playChessSound('capture', muted);
    } else {
      playChessSound('move', muted);
    }
  };

  const triggerBotTurn = async () => {
    const state = get();
    if (state.mode !== 'bot' || state.status !== 'playing') return;
    const chess = new Chess(state.fen);
    const botColor: PieceColor = state.playerColor === 'w' ? 'b' : 'w';
    if (chess.turn() !== botColor) return;

    const myToken = ++activeBotToken;
    const bot = getBotById(state.botId);
    set({ isBotThinking: true });

    // Natural thinking pause so moves feel calm and intentional
    const minDelay = bot.rating < 1000 ? 480 : 380;
    const startedAt = Date.now();

    let chosenUci: string | null = null;
    try {
      const result = await stockfishEngine.search({
        fen: state.fen,
        depth: bot.depth,
        moveTimeMs: bot.moveTimeMs,
        skillLevel: bot.stockfishSkill,
        multiPv: bot.multiPv,
      });
      const picked = selectBotMove(result.candidates, bot);
      chosenUci = picked?.uci ?? result.bestMove;
    } catch {
      const fallback = searchFallbackCandidates(state.fen, Math.max(2, bot.multiPv));
      const picked = selectBotMove(fallback, bot);
      chosenUci = picked?.uci ?? fallback[0]?.uci ?? null;
    }

    const elapsed = Date.now() - startedAt;
    if (elapsed < minDelay) {
      await new Promise((r) => setTimeout(r, minDelay - elapsed));
    }

    if (myToken !== activeBotToken) return;
    const afterWait = get();
    if (afterWait.mode !== 'bot' || afterWait.status !== 'playing') {
      set({ isBotThinking: false });
      return;
    }

    set({ isBotThinking: false });
    if (!chosenUci) return;
    const parsed = parseUciMove(chosenUci);
    if (!parsed) return;

    applyLocalMove(parsed.from, parsed.to, parsed.promotion, true);
  };

  const applyLocalMove = (
    from: string,
    to: string,
    promotion?: PromotionPiece,
    isBotMove = false
  ): boolean => {
    const state = get();
    if (state.status !== 'playing') return false;

    const chess = new Chess(state.fen);
    const tc = TIME_CONTROLS[state.timeControlId];
    const movingColor = chess.turn();

    // Update active player's clock before switching turn
    let nextWhiteMs = state.whiteTimeMs;
    let nextBlackMs = state.blackTimeMs;
    const now = Date.now();
    // Lichess clock rule: clocks & increment activate once both players have completed move 1
    if (state.moves.length >= 2 && state.lastTickAt !== null && tc.initialMs !== null) {
      const delta = Math.max(0, now - state.lastTickAt);
      if (movingColor === 'w' && nextWhiteMs !== null) {
        nextWhiteMs = Math.max(0, nextWhiteMs - delta) + tc.incrementMs;
      } else if (movingColor === 'b' && nextBlackMs !== null) {
        nextBlackMs = Math.max(0, nextBlackMs - delta) + tc.incrementMs;
      }
    }

    let result;
    try {
      result = chess.move({
        from: from as Square,
        to: to as Square,
        promotion: promotion ?? 'q',
      });
    } catch {
      return false;
    }
    if (!result) return false;

    const newMove: MoveRecord = {
      index: state.moves.length,
      san: result.san,
      uci: `${result.from}${result.to}${result.promotion ?? ''}`,
      from: result.from,
      to: result.to,
      promotion: result.promotion as PromotionPiece | undefined,
      color: result.color,
      captured: result.captured,
      fenAfter: chess.fen(),
      timestamp: now,
    };

    const { status: nextStatus, winner: nextWinner } = evaluateGameStatus(chess);
    const nextMoves = [...state.moves, newMove];

    let nextOrientation = state.boardOrientation;
    if (state.mode === 'local' && state.autoFlipLocal && nextStatus === 'playing') {
      nextOrientation = chess.turn() === 'w' ? 'white' : 'black';
    }

    const announcement = `${t(state.locale, 'srMoved')} ${newMove.san}${
      chess.inCheck() ? `, ${t(state.locale, 'srCheck')}` : ''
    }`;

    set({
      fen: chess.fen(),
      moves: nextMoves,
      viewPlyIndex: null,
      status: nextStatus,
      winner: nextWinner,
      whiteTimeMs: nextWhiteMs,
      blackTimeMs: nextBlackMs,
      lastTickAt: nextStatus === 'playing' && nextMoves.length >= 2 ? now : null,
      drawOffer: null,
      hint: null,
      selectedSquare: null,
      pendingPromotion: null,
      boardOrientation: nextOrientation,
      announcement,
    });

    playSoundForMove(result, nextStatus);
    persistLocalIfNeeded();

    if (nextStatus !== 'playing') {
      set({ pendingPremove: null });
      return true;
    }

    // If a bot just moved and user queued a premove, execute it immediately if legal
    if (isBotMove) {
      const premove = get().pendingPremove;
      if (premove) {
        set({ pendingPremove: null });
        const checkChess = new Chess(chess.fen());
        if (checkChess.turn() === get().playerColor) {
          const ok = applyLocalMove(premove.from, premove.to, premove.promotion, false);
          if (!ok) {
            playChessSound('invalid', get().muted);
          }
          return true;
        }
      }
    }

    if (state.mode === 'bot' && !isBotMove) {
      void triggerBotTurn();
    }
    return true;
  };

  return {
    view: 'lobby',
    locale: initialPrefs.locale,
    muted: initialPrefs.muted,
    toast: null,
    announcement: '',

    selectedMode: 'bot',
    selectedBotId: 'maren',
    selectedColorChoice: 'w',
    selectedTimeControl: '5+0',
    autoFlipLocal: false,

    mode: 'bot',
    botId: 'maren',
    playerColor: 'w',
    boardOrientation: 'white',
    timeControlId: '5+0',
    fen: START_FEN,
    moves: [],
    viewPlyIndex: null,
    status: 'idle',
    winner: null,
    whiteTimeMs: TIME_CONTROLS['5+0'].initialMs,
    blackTimeMs: TIME_CONTROLS['5+0'].initialMs,
    lastTickAt: null,
    drawOffer: null,
    isBotThinking: false,
    isHintLoading: false,
    hint: null,
    selectedSquare: null,
    pendingPremove: null,
    pendingPromotion: null,
    confirmResignOpen: false,

    onlineConfigured: isSupabaseConfigured,
    onlineUserId: null,
    onlineGame: null,
    onlineBusy: false,
    onlineError: null,
    connectionState: 'connected',
    hasResumableLocal: false,

    bootstrap: () => {
      startClockLoop();
      const saved = loadLocalGame();
      if (saved && !isGameOverStatus(saved.status) && saved.moves.length > 0) {
        set({ hasResumableLocal: true });
      }
      // Warm up Stockfish silently in background
      void stockfishEngine.init().catch(() => {});

      const lastOnline = loadLastOnlineGameId();
      if (lastOnline && isSupabaseConfigured && window.location.hash === '') {
        // Keep user in lobby by default unless they navigated via hash link
        return;
      }
    },

    setLocale: (locale) => {
      set({ locale });
      savePrefs({ locale, muted: get().muted });
    },

    toggleMute: () => {
      const next = !get().muted;
      set({ muted: next });
      savePrefs({ locale: get().locale, muted: next });
    },

    showToast: (text, tone = 'neutral') => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: { text, tone } });
      toastTimer = setTimeout(() => {
        set({ toast: null });
      }, 3600);
    },

    clearToast: () => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: null });
    },

    setSelectedMode: (selectedMode) => set({ selectedMode, onlineError: null }),
    setSelectedBotId: (selectedBotId) => set({ selectedBotId }),
    setSelectedColorChoice: (selectedColorChoice) => set({ selectedColorChoice }),
    setSelectedTimeControl: (selectedTimeControl) => set({ selectedTimeControl }),
    setAutoFlipLocal: (autoFlipLocal) => set({ autoFlipLocal }),

    goToLobby: () => {
      activeBotToken++;
      stopRealtimeChannels();
      if (get().status === 'searching') {
        void cancelQuickMatch().catch(() => {});
      }
      const saved = loadLocalGame();
      set({
        view: 'lobby',
        isBotThinking: false,
        pendingPromotion: null,
        confirmResignOpen: false,
        hint: null,
        selectedSquare: null,
        pendingPremove: null,
        onlineBusy: false,
        onlineError: null,
        hasResumableLocal: Boolean(saved && !isGameOverStatus(saved.status) && saved.moves.length > 0),
        status: get().status === 'searching' ? 'idle' : get().status,
      });
      navigateHash({ view: 'lobby' });
    },

    resumeSavedLocal: () => {
      const saved = loadLocalGame();
      if (!saved) return;
      activeBotToken++;
      stopRealtimeChannels();

      const tc = TIME_CONTROLS[saved.timeControlId];
      let whiteMs = saved.whiteTimeMs;
      let blackMs = saved.blackTimeMs;
      const now = Date.now();
      const chess = new Chess(saved.fen);
      let nextStatus = saved.status;
      let nextWinner = saved.winner;

      // Account for elapsed time while away only for active clocked games after both players moved (Lichess rule)
      if (saved.status === 'playing' && saved.moves.length >= 2 && saved.lastTickAt && tc.initialMs !== null) {
        const delta = Math.max(0, now - saved.lastTickAt);
        if (chess.turn() === 'w' && whiteMs !== null) {
          whiteMs = Math.max(0, whiteMs - delta);
          if (whiteMs === 0) {
            nextStatus = 'timeout';
            nextWinner = resolveTimeoutWinner(saved.fen, 'w');
          }
        } else if (chess.turn() === 'b' && blackMs !== null) {
          blackMs = Math.max(0, blackMs - delta);
          if (blackMs === 0) {
            nextStatus = 'timeout';
            nextWinner = resolveTimeoutWinner(saved.fen, 'b');
          }
        }
      }

      set({
        view: 'game',
        mode: saved.mode,
        botId: saved.botId,
        playerColor: saved.playerColor,
        timeControlId: saved.timeControlId,
        autoFlipLocal: saved.autoFlipLocal,
        fen: saved.fen,
        moves: saved.moves,
        viewPlyIndex: null,
        status: nextStatus,
        winner: nextWinner,
        whiteTimeMs: whiteMs,
        blackTimeMs: blackMs,
        lastTickAt: nextStatus === 'playing' && saved.moves.length >= 2 ? now : null,
        drawOffer: saved.drawOffer,
        boardOrientation: saved.boardOrientation,
        selectedSquare: null,
        pendingPremove: null,
        pendingPromotion: null,
        hint: null,
        isBotThinking: false,
        confirmResignOpen: false,
        onlineGame: null,
      });
      navigateHash({ view: 'play' });

      if (saved.mode === 'bot' && nextStatus === 'playing' && chess.turn() !== saved.playerColor) {
        void triggerBotTurn();
      }
    },

    startLocalGame: () => {
      activeBotToken++;
      stopRealtimeChannels();
      saveLastOnlineGameId(null);
      const { selectedTimeControl, autoFlipLocal } = get();
      const tc = TIME_CONTROLS[selectedTimeControl];

      set({
        view: 'game',
        mode: 'local',
        playerColor: 'w',
        boardOrientation: 'white',
        timeControlId: selectedTimeControl,
        autoFlipLocal,
        fen: START_FEN,
        moves: [],
        viewPlyIndex: null,
        status: 'playing',
        winner: null,
        whiteTimeMs: tc.initialMs,
        blackTimeMs: tc.initialMs,
        lastTickAt: null,
        drawOffer: null,
        isBotThinking: false,
        isHintLoading: false,
        hint: null,
        selectedSquare: null,
        pendingPremove: null,
        pendingPromotion: null,
        confirmResignOpen: false,
        onlineGame: null,
      });
      persistLocalIfNeeded();
      navigateHash({ view: 'play' });
    },

    startBotGame: () => {
      activeBotToken++;
      stopRealtimeChannels();
      saveLastOnlineGameId(null);
      const { selectedBotId, selectedColorChoice, selectedTimeControl } = get();
      const tc = TIME_CONTROLS[selectedTimeControl];
      const playerColor: PieceColor =
        selectedColorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : selectedColorChoice;

      set({
        view: 'game',
        mode: 'bot',
        botId: selectedBotId,
        playerColor,
        boardOrientation: playerColor === 'w' ? 'white' : 'black',
        timeControlId: selectedTimeControl,
        fen: START_FEN,
        moves: [],
        viewPlyIndex: null,
        status: 'playing',
        winner: null,
        whiteTimeMs: tc.initialMs,
        blackTimeMs: tc.initialMs,
        lastTickAt: null,
        drawOffer: null,
        isBotThinking: false,
        isHintLoading: false,
        hint: null,
        selectedSquare: null,
        pendingPremove: null,
        pendingPromotion: null,
        confirmResignOpen: false,
        onlineGame: null,
      });
      persistLocalIfNeeded();
      navigateHash({ view: 'play' });

      if (playerColor === 'b') {
        void triggerBotTurn();
      }
    },

    restartSameSetup: () => {
      const state = get();
      if (state.mode === 'local') {
        set({ selectedTimeControl: state.timeControlId });
        get().startLocalGame();
      } else if (state.mode === 'bot') {
        set({ selectedBotId: state.botId, selectedTimeControl: state.timeControlId });
        get().startBotGame();
      } else {
        void get().requestRematch();
      }
    },

    // --- Online Multiplayer (Supabase Edge Functions + Realtime) ---

    createFriendRoom: async () => {
      if (!isSupabaseConfigured) {
        set({ onlineError: t(get().locale, 'supabaseNotConfiguredTitle') });
        return;
      }
      set({ onlineBusy: true, onlineError: null });
      try {
        const userId = await ensureAnonymousSession();
        const game = await createOnlineRoom(get().selectedTimeControl);
        set({ onlineUserId: userId, onlineBusy: false, mode: 'online_friend' });
        get().applyOnlineSnapshot(game);
        saveLastOnlineGameId(game.id);
        navigateHash({ view: 'online', gameId: game.id });

        stopRealtimeChannels();
        gameChannel = subscribeToGame(
          game.id,
          (updated) => get().applyOnlineSnapshot(updated),
          (st) => {
            if (st === 'SUBSCRIBED') {
              set({ connectionState: 'connected' });
              void fetchOnlineGame(game.id).then((fresh) => {
                if (fresh) get().applyOnlineSnapshot(fresh);
              });
            } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') {
              set({ connectionState: 'reconnecting' });
            } else {
              set({ connectionState: 'disconnected' });
            }
          }
        );
      } catch (err) {
        set({
          onlineBusy: false,
          onlineError: err instanceof Error ? err.message : t(get().locale, 'onlineErrorGeneric'),
        });
      }
    },

    joinFriendRoom: async (code) => {
      const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleaned.length < 4) {
        set({ onlineError: t(get().locale, 'invalidRoomCode') });
        return;
      }
      if (!isSupabaseConfigured) {
        set({ onlineError: t(get().locale, 'supabaseNotConfiguredTitle') });
        return;
      }
      set({ onlineBusy: true, onlineError: null });
      try {
        const userId = await ensureAnonymousSession();
        const game = await joinOnlineRoom(cleaned);
        set({ onlineUserId: userId, onlineBusy: false, mode: 'online_friend' });
        get().applyOnlineSnapshot(game);
        saveLastOnlineGameId(game.id);
        navigateHash({ view: 'online', gameId: game.id });

        stopRealtimeChannels();
        gameChannel = subscribeToGame(
          game.id,
          (updated) => get().applyOnlineSnapshot(updated),
          (st) => {
            if (st === 'SUBSCRIBED') {
              set({ connectionState: 'connected' });
              void fetchOnlineGame(game.id).then((fresh) => {
                if (fresh) get().applyOnlineSnapshot(fresh);
              });
            } else {
              set({ connectionState: 'reconnecting' });
            }
          }
        );
      } catch (err) {
        set({
          onlineBusy: false,
          onlineError: err instanceof Error ? err.message : t(get().locale, 'onlineErrorGeneric'),
        });
      }
    },

    startQuickMatch: async () => {
      if (!isSupabaseConfigured) {
        set({ onlineError: t(get().locale, 'supabaseNotConfiguredTitle') });
        return;
      }
      set({ onlineBusy: true, onlineError: null });
      try {
        const userId = await ensureAnonymousSession();
        set({ onlineUserId: userId, mode: 'online_quick' });
        const result = await quickMatchOnline(get().selectedTimeControl);
        if (result.status === 'matched' && result.game) {
          set({ onlineBusy: false });
          await get().openOnlineGame(result.game.id);
          return;
        }
        set({
          view: 'game',
          status: 'searching',
          timeControlId: get().selectedTimeControl,
          onlineBusy: false,
        });
        stopRealtimeChannels();
        matchmakingChannel = subscribeToMatchmaking(userId, (game) => {
          stopRealtimeChannels();
          void get().openOnlineGame(game.id);
        });
      } catch (err) {
        set({
          onlineBusy: false,
          onlineError: err instanceof Error ? err.message : t(get().locale, 'onlineErrorGeneric'),
        });
      }
    },

    stopQuickMatch: async () => {
      stopRealtimeChannels();
      try {
        await cancelQuickMatch();
      } catch {
        // Ignore cleanup errors
      }
      set({ status: 'idle', view: 'lobby' });
      navigateHash({ view: 'lobby' });
    },

    openOnlineGame: async (gameId) => {
      if (!isSupabaseConfigured) {
        set({ onlineError: t(get().locale, 'supabaseNotConfiguredTitle'), view: 'lobby' });
        return;
      }
      set({ onlineBusy: true, onlineError: null });
      try {
        const userId = await ensureAnonymousSession();
        const game = await fetchOnlineGame(gameId);
        if (!game) {
          throw new Error(t(get().locale, 'onlineErrorGeneric'));
        }
        set({ onlineUserId: userId, onlineBusy: false, mode: 'online_friend' });
        get().applyOnlineSnapshot(game);
        saveLastOnlineGameId(game.id);
        navigateHash({ view: 'online', gameId: game.id });

        stopRealtimeChannels();
        gameChannel = subscribeToGame(
          game.id,
          (updated) => get().applyOnlineSnapshot(updated),
          (st) => {
            if (st === 'SUBSCRIBED') {
              set({ connectionState: 'connected' });
              void fetchOnlineGame(game.id).then((fresh) => {
                if (fresh) get().applyOnlineSnapshot(fresh);
              });
            } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') {
              set({ connectionState: 'reconnecting' });
            } else {
              set({ connectionState: 'disconnected' });
            }
          }
        );
      } catch (err) {
        set({
          onlineBusy: false,
          onlineError: err instanceof Error ? err.message : t(get().locale, 'onlineErrorGeneric'),
          view: 'lobby',
        });
      }
    },

    applyOnlineSnapshot: (record) => {
      const prev = get();
      const userId = prev.onlineUserId;
      const myColor: PieceColor = record.black_player_id === userId ? 'b' : 'w';
      const parsedMoves = parseMovesFromPgn(record.pgn);
      const nextStatus = mapOnlineStatus(record);
      const { whiteMs, blackMs } = getEffectiveOnlineClocks(record);

      // Follow rematch game automatically if created
      if (record.rematch_game_id && record.rematch_game_id !== prev.onlineGame?.id) {
        void get().openOnlineGame(record.rematch_game_id);
        return;
      }

      const prevMoveCount = prev.onlineGame?.id === record.id ? prev.moves.length : parsedMoves.length;
      const hasNewMove = parsedMoves.length > prevMoveCount;

      set({
        view: 'game',
        onlineGame: record,
        playerColor: myColor,
        boardOrientation: myColor === 'w' ? 'white' : 'black',
        timeControlId: record.time_control,
        fen: record.fen,
        moves: parsedMoves,
        viewPlyIndex: hasNewMove ? null : prev.viewPlyIndex,
        status: nextStatus,
        winner: record.winner,
        whiteTimeMs: whiteMs,
        blackTimeMs: blackMs,
        lastTickAt: record.status === 'playing' ? Date.now() : null,
        drawOffer: record.draw_offered_by ? { offeredBy: record.draw_offered_by } : null,
        hint: null,
        connectionState: 'connected',
        confirmResignOpen: false,
      });

      if (hasNewMove) {
        const last = parsedMoves[parsedMoves.length - 1]!;
        playSoundForMove(
          {
            flags: last.san.includes('O-O') ? 'k' : last.captured ? 'c' : '',
            san: last.san,
            captured: last.captured,
          },
          nextStatus
        );
      }

      // Execute online premove immediately when it becomes our turn
      if (hasNewMove && nextStatus === 'playing' && record.turn === myColor) {
        const premove = get().pendingPremove;
        if (premove) {
          set({ pendingPremove: null });
          void get().commitMove(premove.from, premove.to, premove.promotion);
        }
      }
    },

    // --- Core Gameplay Actions ---

    handleSquareClick: (square) => {
      const state = get();
      if (state.status !== 'playing') return;
      if (state.viewPlyIndex !== null) {
        set({ viewPlyIndex: null, selectedSquare: null });
        return;
      }

      const chess = new Chess(state.fen);
      const isOnline = state.mode === 'online_friend' || state.mode === 'online_quick';
      const isMyTurn =
        state.mode === 'local'
          ? true
          : chess.turn() === state.playerColor;

      const clickedPiece = chess.get(square as Square);

      // Premove selection when it's opponent's / bot's turn
      if (!isMyTurn && state.mode !== 'local') {
        if (state.selectedSquare && state.selectedSquare !== square) {
          if (isValidPremove(state.fen, state.selectedSquare, square, state.playerColor)) {
            const srcPiece = chess.get(state.selectedSquare as Square);
            const targetRank = square[1];
            const needsPromo =
              srcPiece?.type === 'p' &&
              ((state.playerColor === 'w' && targetRank === '8') ||
                (state.playerColor === 'b' && targetRank === '1'));
            if (needsPromo) {
              set({
                pendingPromotion: {
                  from: state.selectedSquare,
                  to: square,
                  color: state.playerColor,
                  isPremove: true,
                },
                selectedSquare: null,
              });
            } else {
              set({
                pendingPremove: { from: state.selectedSquare, to: square },
                selectedSquare: null,
              });
            }
            return;
          }
        }
        if (clickedPiece && clickedPiece.color === state.playerColor) {
          set({ selectedSquare: state.selectedSquare === square ? null : square });
        } else {
          set({ selectedSquare: null, pendingPremove: null });
        }
        return;
      }

      // Clicking selected square deselects it
      if (state.selectedSquare === square) {
        set({ selectedSquare: null });
        return;
      }

      // Attempt move if a square was already selected
      if (state.selectedSquare) {
        const from = state.selectedSquare;
        const legal = chess
          .moves({ square: from as Square, verbose: true })
          .some((m) => m.to === square);

        if (legal) {
          if (isPromotionMove(chess, from, square)) {
            set({
              pendingPromotion: { from, to: square, color: chess.turn() },
              selectedSquare: null,
            });
            return;
          }
          set({ selectedSquare: null });
          if (isOnline) {
            void get().commitMove(from, square);
          } else {
            applyLocalMove(from, square);
          }
          return;
        }
      }

      // Otherwise select piece if it belongs to side to move
      if (clickedPiece && clickedPiece.color === chess.turn()) {
        set({ selectedSquare: square });
      } else {
        set({ selectedSquare: null });
      }
    },

    handlePieceDrop: (from, to) => {
      const state = get();
      if (state.status !== 'playing' || state.viewPlyIndex !== null) return false;
      if (from === to) return false;

      const chess = new Chess(state.fen);
      const isMyTurn = state.mode === 'local' ? true : chess.turn() === state.playerColor;

      // Queue premove if dragged while waiting for bot/opponent
      if (!isMyTurn && state.mode !== 'local') {
        if (isValidPremove(state.fen, from, to, state.playerColor)) {
          const srcPiece = chess.get(from as Square);
          const targetRank = to[1];
          const needsPromo =
            srcPiece?.type === 'p' &&
            ((state.playerColor === 'w' && targetRank === '8') ||
              (state.playerColor === 'b' && targetRank === '1'));
          if (needsPromo) {
            set({
              pendingPromotion: { from, to, color: state.playerColor, isPremove: true },
              selectedSquare: null,
            });
          } else {
            set({ pendingPremove: { from, to }, selectedSquare: null });
          }
        }
        return false;
      }

      const legal = chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to);
      if (!legal) {
        playChessSound('invalid', state.muted);
        return false;
      }

      if (isPromotionMove(chess, from, to)) {
        set({
          pendingPromotion: { from, to, color: chess.turn() },
          selectedSquare: null,
        });
        return false;
      }

      return state.commitMove(from, to);
    },

    commitMove: (from, to, promotion) => {
      const state = get();
      const isOnline = state.mode === 'online_friend' || state.mode === 'online_quick';
      if (!isOnline) {
        return applyLocalMove(from, to, promotion, false);
      }

      const game = state.onlineGame;
      if (!game || state.status !== 'playing') return false;

      const chess = new Chess(state.fen);
      let preview;
      try {
        preview = chess.move({ from: from as Square, to: to as Square, promotion: promotion ?? 'q' });
      } catch {
        return false;
      }
      if (!preview) return false;

      // Optimistic local preview — authoritative state always comes back from Edge Function
      const optimisticMove: MoveRecord = {
        index: state.moves.length,
        san: preview.san,
        uci: `${preview.from}${preview.to}${preview.promotion ?? ''}`,
        from: preview.from,
        to: preview.to,
        promotion: preview.promotion as PromotionPiece | undefined,
        color: preview.color,
        captured: preview.captured,
        fenAfter: chess.fen(),
        timestamp: Date.now(),
      };
      const prevFen = state.fen;
      const prevMoves = state.moves;

      set({
        fen: chess.fen(),
        moves: [...state.moves, optimisticMove],
        selectedSquare: null,
        pendingPromotion: null,
        hint: null,
      });

      void submitOnlineMove({ gameId: game.id, from, to, promotion })
        .then((updated) => {
          get().applyOnlineSnapshot(updated);
        })
        .catch((err) => {
          set({ fen: prevFen, moves: prevMoves });
          playChessSound('invalid', get().muted);
          get().showToast(
            err instanceof Error ? err.message : t(get().locale, 'onlineErrorGeneric'),
            'warn'
          );
        });

      return true;
    },

    choosePromotion: (piece) => {
      const pending = get().pendingPromotion;
      if (!pending) return;
      if (pending.isPremove) {
        set({
          pendingPremove: { from: pending.from, to: pending.to, promotion: piece },
          pendingPromotion: null,
        });
        return;
      }
      set({ pendingPromotion: null });
      get().commitMove(pending.from, pending.to, piece);
    },

    cancelPromotion: () => set({ pendingPromotion: null }),
    clearPremove: () => set({ pendingPremove: null }),

    flipBoard: () =>
      set((s) => ({
        boardOrientation: s.boardOrientation === 'white' ? 'black' : 'white',
      })),

    undoMove: () => {
      const state = get();
      if (state.mode === 'online_friend' || state.mode === 'online_quick') return;
      if (state.moves.length === 0) return;

      activeBotToken++;
      set({ isBotThinking: false, hint: null, selectedSquare: null, pendingPremove: null });

      let dropCount = 1;
      if (state.mode === 'bot') {
        const chessNow = new Chess(state.fen);
        const isPlayersTurn = chessNow.turn() === state.playerColor;
        // Take back both the bot reply and player move if possible
        if (isPlayersTurn && state.moves.length >= 2) {
          dropCount = 2;
        }
      }

      const nextMoves = state.moves.slice(0, Math.max(0, state.moves.length - dropCount));
      const nextFen = nextMoves.length > 0 ? nextMoves[nextMoves.length - 1]!.fenAfter : START_FEN;

      set({
        fen: nextFen,
        moves: nextMoves,
        viewPlyIndex: null,
        status: 'playing',
        winner: null,
        drawOffer: null,
        lastTickAt: nextMoves.length >= 2 ? Date.now() : null,
      });
      persistLocalIfNeeded();
    },

    requestHint: async () => {
      const state = get();
      if (state.mode !== 'bot' || state.status !== 'playing' || state.isHintLoading) return;
      const chess = new Chess(state.fen);
      if (chess.turn() !== state.playerColor) return;

      set({ isHintLoading: true, hint: null });
      const fenAtRequest = state.fen;

      try {
        const res = await stockfishEngine.search({
          fen: fenAtRequest,
          depth: 10,
          moveTimeMs: 750,
          skillLevel: 20,
          multiPv: 1,
        });
        if (get().fen !== fenAtRequest) {
          set({ isHintLoading: false });
          return;
        }
        const uci = res.bestMove;
        const parsed = uci ? parseUciMove(uci) : null;
        if (parsed && uci) {
          set({
            isHintLoading: false,
            hint: { from: parsed.from, to: parsed.to, uci, scoreCp: res.scoreCp ?? undefined },
          });
          return;
        }
      } catch {
        const fallback = searchFallbackCandidates(fenAtRequest, 1);
        const top = fallback[0];
        if (top && get().fen === fenAtRequest) {
          const parsed = parseUciMove(top.uci);
          if (parsed) {
            set({
              isHintLoading: false,
              hint: { from: parsed.from, to: parsed.to, uci: top.uci, scoreCp: top.scoreCp },
            });
            return;
          }
        }
      }
      set({ isHintLoading: false });
    },

    clearHint: () => set({ hint: null }),

    offerDraw: async () => {
      const state = get();
      if (state.status !== 'playing') return;

      if (state.mode === 'online_friend' || state.mode === 'online_quick') {
        if (!state.onlineGame) return;
        try {
          const updated = await offerOnlineDraw(state.onlineGame.id);
          get().applyOnlineSnapshot(updated);
          get().showToast(t(state.locale, 'drawOfferSent'), 'neutral');
        } catch (err) {
          get().showToast(
            err instanceof Error ? err.message : t(state.locale, 'onlineErrorGeneric'),
            'warn'
          );
        }
        return;
      }

      if (state.mode === 'local') {
        const chess = new Chess(state.fen);
        set({ drawOffer: { offeredBy: chess.turn() } });
        return;
      }

      // Bot draw evaluation via Stockfish
      const bot = getBotById(state.botId);
      try {
        const res = await stockfishEngine.search({
          fen: state.fen,
          depth: 8,
          moveTimeMs: 450,
          skillLevel: 18,
          multiPv: 1,
        });
        const chess = new Chess(state.fen);
        const sideScore = res.scoreCp ?? 0;
        const botColor: PieceColor = state.playerColor === 'w' ? 'b' : 'w';
        const scoreFromBotView = chess.turn() === botColor ? sideScore : -sideScore;

        if (shouldBotAcceptDraw(scoreFromBotView, bot)) {
          activeBotToken++;
          set({ status: 'draw_agreement', winner: 'draw', isBotThinking: false, lastTickAt: null });
          playChessSound('end', state.muted);
          persistLocalIfNeeded();
          get().showToast(t(state.locale, 'botAcceptedDraw'), 'sage');
        } else {
          get().showToast(t(state.locale, 'botDeclinedDraw'), 'neutral');
        }
      } catch {
        get().showToast(t(state.locale, 'botDeclinedDraw'), 'neutral');
      }
    },

    respondDraw: async (accept) => {
      const state = get();
      if (state.mode === 'online_friend' || state.mode === 'online_quick') {
        if (!state.onlineGame) return;
        try {
          const updated = await respondOnlineDraw(state.onlineGame.id, accept);
          get().applyOnlineSnapshot(updated);
        } catch (err) {
          get().showToast(
            err instanceof Error ? err.message : t(state.locale, 'onlineErrorGeneric'),
            'warn'
          );
        }
        return;
      }
      if (accept) {
        set({ status: 'draw_agreement', winner: 'draw', drawOffer: null, lastTickAt: null });
        playChessSound('end', state.muted);
      } else {
        set({ drawOffer: null });
      }
      persistLocalIfNeeded();
    },

    openResignConfirm: () => set({ confirmResignOpen: true }),
    closeResignConfirm: () => set({ confirmResignOpen: false }),

    confirmResign: async () => {
      const state = get();
      set({ confirmResignOpen: false });
      if (state.status !== 'playing') return;

      if (state.mode === 'online_friend' || state.mode === 'online_quick') {
        if (!state.onlineGame) return;
        try {
          const updated = await resignOnlineGame(state.onlineGame.id);
          get().applyOnlineSnapshot(updated);
        } catch (err) {
          get().showToast(
            err instanceof Error ? err.message : t(state.locale, 'onlineErrorGeneric'),
            'warn'
          );
        }
        return;
      }

      activeBotToken++;
      const chess = new Chess(state.fen);
      const loser: PieceColor = state.mode === 'local' ? chess.turn() : state.playerColor;
      const winner: PieceColor = loser === 'w' ? 'b' : 'w';
      set({ status: 'resigned', winner, isBotThinking: false, lastTickAt: null, pendingPremove: null });
      playChessSound('end', state.muted);
      persistLocalIfNeeded();
    },

    requestRematch: async () => {
      const state = get();
      if (state.mode === 'online_friend' || state.mode === 'online_quick') {
        if (!state.onlineGame) return;
        try {
          const updated = await requestOnlineRematch(state.onlineGame.id);
          get().applyOnlineSnapshot(updated);
        } catch (err) {
          get().showToast(
            err instanceof Error ? err.message : t(state.locale, 'onlineErrorGeneric'),
            'warn'
          );
        }
        return;
      }
      if (state.mode === 'bot') {
        const nextColor: PieceColor = state.playerColor === 'w' ? 'b' : 'w';
        set({
          selectedColorChoice: nextColor,
          selectedBotId: state.botId,
          selectedTimeControl: state.timeControlId,
        });
        get().startBotGame();
      } else {
        set({ selectedTimeControl: state.timeControlId });
        get().startLocalGame();
      }
    },

    setViewPly: (ply) => set({ viewPlyIndex: ply, selectedSquare: null }),

    stepHistory: (delta) => {
      const state = get();
      if (state.moves.length === 0) return;
      const current = state.viewPlyIndex === null ? state.moves.length - 1 : state.viewPlyIndex;
      let next: number;
      if (delta === 'first') next = -1;
      else if (delta === 'last') {
        set({ viewPlyIndex: null });
        return;
      } else {
        next = Math.max(-1, Math.min(state.moves.length - 1, current + delta));
      }
      set({ viewPlyIndex: next >= state.moves.length - 1 ? null : next, selectedSquare: null });
    },

    getPlayerDisplayNames: () => {
      const state = get();
      const loc = state.locale;
      if (state.mode === 'bot') {
        const bot = getBotById(state.botId);
        const botLabel = `${bot.name} (${bot.rating})`;
        return state.playerColor === 'w'
          ? { white: t(loc, 'you'), black: botLabel }
          : { white: botLabel, black: t(loc, 'you') };
      }
      if (state.mode === 'local') {
        return { white: t(loc, 'playerWhite'), black: t(loc, 'playerBlack') };
      }
      return state.playerColor === 'w'
        ? { white: t(loc, 'you'), black: t(loc, 'opponentTurn').split(' ')[0] ?? 'Opponent' }
        : { white: t(loc, 'opponentTurn').split(' ')[0] ?? 'Opponent', black: t(loc, 'you') };
    },

    getCurrentPgn: () => {
      const state = get();
      const names = get().getPlayerDisplayNames();
      const tc = TIME_CONTROLS[state.timeControlId];
      return buildPgn({
        moves: state.moves,
        whiteName: names.white,
        blackName: names.black,
        winner: state.winner,
        timeControlLabel: tc.id === 'unlimited' ? '-' : `${tc.initialMs! / 1000}+${tc.incrementMs / 1000}`,
      });
    },

    tickClock: () => {
      const state = get();
      if (state.status !== 'playing' || state.view !== 'game') return;
      const tc = TIME_CONTROLS[state.timeControlId];
      if (tc.initialMs === null) return;

      const isOnline = state.mode === 'online_friend' || state.mode === 'online_quick';
      if (isOnline && state.onlineGame) {
        if (state.moves.length === 0) return;
        const { whiteMs, blackMs } = getEffectiveOnlineClocks(state.onlineGame);
        set({ whiteTimeMs: whiteMs, blackTimeMs: blackMs });
        if ((whiteMs === 0 || blackMs === 0) && Date.now() - lastOnlineTimeoutClaim > 3000) {
          lastOnlineTimeoutClaim = Date.now();
          void claimOnlineTimeout(state.onlineGame.id)
            .then((updated) => get().applyOnlineSnapshot(updated))
            .catch(() => {});
        }
        return;
      }

      if (state.moves.length < 2 || state.lastTickAt === null) return;
      const now = Date.now();
      const delta = Math.max(0, now - state.lastTickAt);
      if (delta === 0) return;

      const chess = new Chess(state.fen);
      if (chess.turn() === 'w' && state.whiteTimeMs !== null) {
        const nextWhite = Math.max(0, state.whiteTimeMs - delta);
        if (nextWhite === 0) {
          activeBotToken++;
          set({
            whiteTimeMs: 0,
            status: 'timeout',
            winner: resolveTimeoutWinner(state.fen, 'w'),
            isBotThinking: false,
            lastTickAt: null,
            pendingPremove: null,
          });
          playChessSound('end', state.muted);
          persistLocalIfNeeded();
        } else {
          set({ whiteTimeMs: nextWhite, lastTickAt: now });
        }
      } else if (chess.turn() === 'b' && state.blackTimeMs !== null) {
        const nextBlack = Math.max(0, state.blackTimeMs - delta);
        if (nextBlack === 0) {
          activeBotToken++;
          set({
            blackTimeMs: 0,
            status: 'timeout',
            winner: resolveTimeoutWinner(state.fen, 'b'),
            isBotThinking: false,
            lastTickAt: null,
            pendingPremove: null,
          });
          playChessSound('end', state.muted);
          persistLocalIfNeeded();
        } else {
          set({ blackTimeMs: nextBlack, lastTickAt: now });
        }
      }
    },
  };
});

export { t as translateKey };
export type { TranslationKey };
