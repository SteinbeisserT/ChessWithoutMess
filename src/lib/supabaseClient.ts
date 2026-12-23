import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { OnlineGameRecord, PromotionPiece, TimeControlId } from '../types/chess';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('http') &&
    !SUPABASE_URL.includes('YOUR_PROJECT')
);

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return clientInstance;
}

export async function ensureAnonymousSession(): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('SUPABASE_NOT_CONFIGURED');

  const { data: existing } = await client.auth.getSession();
  if (existing.session?.user?.id) {
    return existing.session.user.id;
  }

  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user?.id) {
    throw new Error(error?.message || 'ANONYMOUS_AUTH_FAILED');
  }
  return data.user.id;
}

interface ActionResponse<T = unknown> {
  ok: boolean;
  error?: string;
  game?: OnlineGameRecord;
  queueStatus?: 'matched' | 'waiting' | 'cancelled';
  data?: T;
}

async function invokeChessAction(payload: Record<string, unknown>): Promise<ActionResponse> {
  const client = getSupabaseClient();
  if (!client) throw new Error('SUPABASE_NOT_CONFIGURED');

  await ensureAnonymousSession();

  const { data, error } = await client.functions.invoke('chess-action', {
    body: payload,
  });

  if (error) {
    throw new Error(error.message || 'EDGE_FUNCTION_ERROR');
  }

  const res = data as ActionResponse;
  if (!res?.ok) {
    throw new Error(res?.error || 'ACTION_REJECTED');
  }
  return res;
}

export async function createOnlineRoom(timeControl: TimeControlId): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'create_room', timeControl });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function joinOnlineRoom(roomCode: string): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({
    action: 'join_room',
    roomCode: roomCode.trim().toUpperCase(),
  });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function quickMatchOnline(timeControl: TimeControlId): Promise<{
  status: 'matched' | 'waiting';
  game?: OnlineGameRecord;
}> {
  const res = await invokeChessAction({ action: 'quick_match', timeControl });
  if (res.queueStatus === 'matched' && res.game) {
    return { status: 'matched', game: res.game };
  }
  return { status: 'waiting' };
}

export async function cancelQuickMatch(): Promise<void> {
  await invokeChessAction({ action: 'cancel_match' });
}

export async function fetchOnlineGame(gameId: string): Promise<OnlineGameRecord | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  await ensureAnonymousSession();

  const { data, error } = await client
    .from('games')
    .select('*')
    .eq('id', gameId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as OnlineGameRecord | null) ?? null;
}

export async function submitOnlineMove(params: {
  gameId: string;
  from: string;
  to: string;
  promotion?: PromotionPiece;
}): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({
    action: 'move',
    gameId: params.gameId,
    from: params.from,
    to: params.to,
    promotion: params.promotion,
  });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function resignOnlineGame(gameId: string): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'resign', gameId });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function offerOnlineDraw(gameId: string): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'offer_draw', gameId });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function respondOnlineDraw(gameId: string, accept: boolean): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'respond_draw', gameId, accept });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function claimOnlineTimeout(gameId: string): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'claim_timeout', gameId });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export async function requestOnlineRematch(gameId: string): Promise<OnlineGameRecord> {
  const res = await invokeChessAction({ action: 'rematch', gameId });
  if (!res.game) throw new Error('MISSING_GAME');
  return res.game;
}

export function subscribeToGame(
  gameId: string,
  onUpdate: (game: OnlineGameRecord) => void,
  onStatus?: (status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'CLOSED' | 'TIMED_OUT') => void
): RealtimeChannel | null {
  const client = getSupabaseClient();
  if (!client) return null;

  const channel = client
    .channel(`game:${gameId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'games',
        filter: `id=eq.${gameId}`,
      },
      (payload) => {
        if (payload.new) {
          onUpdate(payload.new as OnlineGameRecord);
        }
      }
    )
    .subscribe((status) => {
      onStatus?.(status as 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'CLOSED' | 'TIMED_OUT');
    });

  return channel;
}

export function subscribeToMatchmaking(
  userId: string,
  onMatched: (game: OnlineGameRecord) => void
): RealtimeChannel | null {
  const client = getSupabaseClient();
  if (!client) return null;

  const channel = client
    .channel(`matchmaking:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'games',
        filter: `white_player_id=eq.${userId}`,
      },
      (payload) => {
        const game = payload.new as OnlineGameRecord;
        if (game.status === 'playing') onMatched(game);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'games',
        filter: `black_player_id=eq.${userId}`,
      },
      (payload) => {
        const game = payload.new as OnlineGameRecord;
        if (game.status === 'playing') onMatched(game);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'games',
        filter: `white_player_id=eq.${userId}`,
      },
      (payload) => {
        const game = payload.new as OnlineGameRecord;
        if (game.status === 'playing') onMatched(game);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'games',
        filter: `black_player_id=eq.${userId}`,
      },
      (payload) => {
        const game = payload.new as OnlineGameRecord;
        if (game.status === 'playing') onMatched(game);
      }
    )
    .subscribe();

  return channel;
}

export function buildInviteUrl(roomCode: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/join/${roomCode.toUpperCase()}`;
}
