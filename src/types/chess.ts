export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export type Locale = 'de' | 'en';

export type GameMode = 'bot' | 'local' | 'online_friend' | 'online_quick';

export type TimeControlId = '1+0' | '3+2' | '5+0' | '10+0' | 'unlimited';

export interface TimeControl {
  id: TimeControlId;
  initialMs: number | null; // null = unlimited
  incrementMs: number;
  labelKey: 'tcBullet' | 'tcBlitz32' | 'tcBlitz50' | 'tcRapid' | 'tcUnlimited';
}

export const TIME_CONTROLS: Record<TimeControlId, TimeControl> = {
  '1+0': { id: '1+0', initialMs: 60_000, incrementMs: 0, labelKey: 'tcBullet' },
  '3+2': { id: '3+2', initialMs: 180_000, incrementMs: 2_000, labelKey: 'tcBlitz32' },
  '5+0': { id: '5+0', initialMs: 300_000, incrementMs: 0, labelKey: 'tcBlitz50' },
  '10+0': { id: '10+0', initialMs: 600_000, incrementMs: 0, labelKey: 'tcRapid' },
  unlimited: { id: 'unlimited', initialMs: null, incrementMs: 0, labelKey: 'tcUnlimited' },
};

export const TIME_CONTROL_LIST: TimeControl[] = [
  TIME_CONTROLS['1+0'],
  TIME_CONTROLS['3+2'],
  TIME_CONTROLS['5+0'],
  TIME_CONTROLS['10+0'],
  TIME_CONTROLS.unlimited,
];

export type ColorChoice = 'w' | 'b' | 'random';

export type BotId = 'lina' | 'tarek' | 'maren' | 'victor' | 'klara';

export interface BotProfile {
  id: BotId;
  name: string;
  rating: number;
  title: Record<Locale, string>;
  description: Record<Locale, string>;
  accent: string;
  secondaryAccent: string;
  stockfishSkill: number; // 0..20
  depth: number; // 1..15
  moveTimeMs: number;
  multiPv: number; // how many candidate moves to consider
  blunderChance: number; // 0..1 chance to play a suboptimal human-like move
  maxCpLoss: number; // maximum centipawn drop for weighted candidate picking
  temperature: number; // softmax temperature in centipawns
}

export type GameStatus =
  | 'idle'
  | 'waiting'
  | 'searching'
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_threefold'
  | 'draw_fifty'
  | 'draw_insufficient'
  | 'draw_agreement'
  | 'resigned'
  | 'timeout';

export interface MoveRecord {
  index: number; // 0-based ply index
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: PromotionPiece;
  color: PieceColor;
  captured?: PieceType;
  fenAfter: string;
  timestamp: number;
}

export interface PendingPremove {
  from: string;
  to: string;
  promotion?: PromotionPiece;
}

export interface PendingPromotion {
  from: string;
  to: string;
  color: PieceColor;
  isPremove?: boolean;
}

export interface HintMove {
  from: string;
  to: string;
  uci: string;
  scoreCp?: number;
}

export interface DrawOfferState {
  offeredBy: PieceColor;
}

export interface OnlineGameRecord {
  id: string;
  room_code: string;
  white_player_id: string | null;
  black_player_id: string | null;
  fen: string;
  pgn: string;
  turn: PieceColor;
  status: string;
  winner: PieceColor | 'draw' | null;
  result_reason: string | null;
  time_control: TimeControlId;
  white_time_ms: number | null;
  black_time_ms: number | null;
  last_move_at: string | null;
  last_move_from: string | null;
  last_move_to: string | null;
  draw_offered_by: PieceColor | null;
  rematch_requested_by: string | null;
  rematch_game_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaterialSummary {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  whiteAdvantage: number; // positive = white up, negative = black up
}

export interface PersistedLocalGame {
  mode: 'bot' | 'local';
  botId: BotId;
  playerColor: PieceColor;
  timeControlId: TimeControlId;
  autoFlipLocal: boolean;
  fen: string;
  moves: MoveRecord[];
  status: GameStatus;
  winner: PieceColor | 'draw' | null;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  lastTickAt: number | null;
  drawOffer: DrawOfferState | null;
  boardOrientation: 'white' | 'black';
  savedAt: number;
}

export type AppView = 'lobby' | 'game';

export type HashRoute =
  | { view: 'lobby' }
  | { view: 'play' }
  | { view: 'join'; code: string }
  | { view: 'online'; gameId: string };
