// Supabase Edge Function: chess-action
// Serverseitige Autorität für alle Online-Schachaktionen:
// - Prüft Authentifizierung (JWT)
// - Validiert Zugrecht, Legalität, Matt/Patt/Remis via chess.js
// - Berechnet und erzwingt Uhren serverseitig

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { Chess } from 'npm:chess.js@1.4.0';

type TimeControlId = '1+0' | '3+2' | '5+0' | '10+0' | 'unlimited';

const TIME_CONTROLS: Record<TimeControlId, { initialMs: number | null; incrementMs: number }> = {
  '1+0': { initialMs: 60_000, incrementMs: 0 },
  '3+2': { initialMs: 180_000, incrementMs: 2_000 },
  '5+0': { initialMs: 300_000, incrementMs: 0 },
  '10+0': { initialMs: 600_000, incrementMs: 0 },
  unlimited: { initialMs: null, incrementMs: 0 },
};

function resolveTimeoutWinner(chess: Chess, flaggedColor: 'w' | 'b'): 'w' | 'b' | 'draw' {
  const opponentColor = flaggedColor === 'w' ? 'b' : 'w';
  const board = chess.board();
  const opp = { p: 0, n: 0, bLight: 0, bDark: 0, r: 0, q: 0 };
  const def = { p: 0, n: 0, bLight: 0, bDark: 0, r: 0, q: 0 };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r]?.[c];
      if (!piece || piece.type === 'k') continue;
      const target = piece.color === opponentColor ? opp : def;
      if (piece.type === 'b') {
        if ((r + c) % 2 === 0) target.bLight += 1;
        else target.bDark += 1;
      } else {
        target[piece.type] += 1;
      }
    }
  }

  if (opp.p > 0 || opp.q > 0 || opp.r > 0) return opponentColor;
  const oppBishops = opp.bLight + opp.bDark;
  if (opp.n === 0 && oppBishops === 0) return 'draw';
  if (opp.n >= 2 || (opp.n >= 1 && oppBishops >= 1) || (opp.bLight > 0 && opp.bDark > 0)) {
    return opponentColor;
  }
  if (opp.n === 1 && oppBishops === 0) {
    return def.p + def.q + def.r + def.n + def.bLight + def.bDark > 0 ? opponentColor : 'draw';
  }
  if (opp.bLight > 0 && opp.bDark === 0) {
    return def.p + def.q + def.r + def.n + def.bDark > 0 ? opponentColor : 'draw';
  }
  if (opp.bDark > 0 && opp.bLight === 0) {
    return def.p + def.q + def.r + def.n + def.bLight > 0 ? opponentColor : 'draw';
  }
  return 'draw';
}

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGIN') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  let allowOrigin = '*';
  if (ALLOWED_ORIGINS.length > 0) {
    allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!;
  } else if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    allowOrigin = origin;
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(req: Request, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

function randomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function isValidTimeControl(val: unknown): val is TimeControlId {
  return typeof val === 'string' && val in TIME_CONTROLS;
}

function isSquare(val: unknown): val is string {
  return typeof val === 'string' && /^[a-h][1-8]$/.test(val);
}

function evaluateStatus(chess: Chess): {
  status: string;
  winner: 'w' | 'b' | 'draw' | null;
} {
  if (chess.isCheckmate()) {
    return { status: 'checkmate', winner: chess.turn() === 'w' ? 'b' : 'w' };
  }
  if (chess.isStalemate()) return { status: 'stalemate', winner: 'draw' };
  if (chess.isThreefoldRepetition()) return { status: 'draw_threefold', winner: 'draw' };
  if (chess.isInsufficientMaterial()) return { status: 'draw_insufficient', winner: 'draw' };
  if (chess.isDraw()) return { status: 'draw_fifty', winner: 'draw' };
  return { status: 'playing', winner: null };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return json(req, 405, { ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(req, 500, { ok: false, error: 'Server misconfigured' });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return json(req, 401, { ok: false, error: 'Unauthorized' });
  }

  // Caller identity check using anon client + caller JWT
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return json(req, 401, { ok: false, error: 'Invalid session' });
  }
  const userId = userData.user.id;

  // Service-role client strictly inside Edge Function for authoritative DB writes
  const admin = createClient(supabaseUrl, serviceRoleKey);

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(req, 400, { ok: false, error: 'Invalid JSON body' });
  }

  const action = String(payload.action ?? '');

  // 1. CREATE PRIVATE ROOM
  if (action === 'create_room') {
    const tc = isValidTimeControl(payload.timeControl) ? payload.timeControl : '5+0';
    const spec = TIME_CONTROLS[tc];
    const startAsWhite = crypto.getRandomValues(new Uint8Array(1))[0]! % 2 === 0;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomRoomCode();
      const { data, error } = await admin
        .from('games')
        .insert({
          room_code: code,
          white_player_id: startAsWhite ? userId : null,
          black_player_id: startAsWhite ? null : userId,
          time_control: tc,
          white_time_ms: spec.initialMs,
          black_time_ms: spec.initialMs,
          status: 'waiting',
        })
        .select('*')
        .single();

      if (!error && data) {
        return json(req, 200, { ok: true, game: data });
      }
    }
    return json(req, 500, { ok: false, error: 'Could not allocate room code' });
  }

  // 2. JOIN PRIVATE ROOM
  if (action === 'join_room') {
    const rawCode = String(payload.roomCode ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (rawCode.length < 4 || rawCode.length > 10) {
      return json(req, 400, { ok: false, error: 'Ungültiger Raumcode' });
    }

    const { data: existing, error: findErr } = await admin
      .from('games')
      .select('*')
      .eq('room_code', rawCode)
      .maybeSingle();

    if (findErr || !existing) {
      return json(req, 404, { ok: false, error: 'Raum nicht gefunden' });
    }

    // Rejoin if already seated
    if (existing.white_player_id === userId || existing.black_player_id === userId) {
      return json(req, 200, { ok: true, game: existing });
    }

    if (existing.status !== 'waiting') {
      return json(req, 409, { ok: false, error: 'Partie ist bereits voll oder beendet' });
    }

    const updates =
      existing.white_player_id === null
        ? { white_player_id: userId, status: 'playing', last_move_at: null }
        : { black_player_id: userId, status: 'playing', last_move_at: null };

    const { data: updated, error: updErr } = await admin
      .from('games')
      .update(updates)
      .eq('id', existing.id)
      .eq('status', 'waiting')
      .select('*')
      .single();

    if (updErr || !updated) {
      return json(req, 409, { ok: false, error: 'Raum wurde bereits besetzt' });
    }
    return json(req, 200, { ok: true, game: updated });
  }

  // 3. QUICK MATCHMAKING
  if (action === 'quick_match') {
    const tc = isValidTimeControl(payload.timeControl) ? payload.timeControl : '5+0';
    const spec = TIME_CONTROLS[tc];

    // Look for another waiting player with same time control
    const { data: waitingRow } = await admin
      .from('matchmaking_queue')
      .select('*')
      .eq('time_control', tc)
      .neq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (waitingRow) {
      // Remove matched opponent atomically
      const { data: deleted } = await admin
        .from('matchmaking_queue')
        .delete()
        .eq('id', waitingRow.id)
        .select('*')
        .maybeSingle();

      if (deleted) {
        await admin.from('matchmaking_queue').delete().eq('user_id', userId);
        const swap = crypto.getRandomValues(new Uint8Array(1))[0]! % 2 === 0;
        const { data: game, error: createErr } = await admin
          .from('games')
          .insert({
            room_code: randomRoomCode(),
            white_player_id: swap ? userId : waitingRow.user_id,
            black_player_id: swap ? waitingRow.user_id : userId,
            time_control: tc,
            white_time_ms: spec.initialMs,
            black_time_ms: spec.initialMs,
            status: 'playing',
          })
          .select('*')
          .single();

        if (!createErr && game) {
          return json(req, 200, { ok: true, queueStatus: 'matched', game });
        }
      }
    }

    // Queue current user
    await admin.from('matchmaking_queue').upsert(
      { user_id: userId, time_control: tc, created_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    return json(req, 200, { ok: true, queueStatus: 'waiting' });
  }

  // 4. CANCEL MATCHMAKING
  if (action === 'cancel_match') {
    await admin.from('matchmaking_queue').delete().eq('user_id', userId);
    return json(req, 200, { ok: true, queueStatus: 'cancelled' });
  }

  // Load game for all in-game actions
  const gameId = String(payload.gameId ?? '');
  if (!gameId) {
    return json(req, 400, { ok: false, error: 'Missing gameId' });
  }
  const { data: game, error: gameErr } = await admin
    .from('games')
    .select('*')
    .eq('id', gameId)
    .maybeSingle();

  if (gameErr || !game) {
    return json(req, 404, { ok: false, error: 'Partie nicht gefunden' });
  }

  const isWhite = game.white_player_id === userId;
  const isBlack = game.black_player_id === userId;
  if (!isWhite && !isBlack) {
    return json(req, 403, { ok: false, error: 'Kein Teilnehmer dieser Partie' });
  }
  const callerColor: 'w' | 'b' = isWhite ? 'w' : 'b';

  // 5. SERVER-AUTHORITATIVE MOVE
  if (action === 'move') {
    if (game.status !== 'playing') {
      return json(req, 409, { ok: false, error: 'Partie läuft nicht mehr' });
    }
    if (game.turn !== callerColor) {
      return json(req, 403, { ok: false, error: 'Nicht am Zug' });
    }
    if (!isSquare(payload.from) || !isSquare(payload.to)) {
      return json(req, 400, { ok: false, error: 'Ungültiges Feld' });
    }
    const promo =
      typeof payload.promotion === 'string' && /^[qrbn]$/.test(payload.promotion)
        ? (payload.promotion as 'q' | 'r' | 'b' | 'n')
        : undefined;

    const chess = new Chess();
    if (game.pgn && game.pgn.trim()) {
      chess.loadPgn(game.pgn);
    } else {
      chess.load(game.fen);
    }

    const tcSpec = TIME_CONTROLS[game.time_control as TimeControlId] ?? TIME_CONTROLS['5+0'];
    const now = new Date();
    let whiteTimeMs: number | null = game.white_time_ms;
    let blackTimeMs: number | null = game.black_time_ms;

    // Lichess clock rule: server clock & increment activate after both players complete move 1
    if (tcSpec.initialMs !== null && game.last_move_at && chess.history().length >= 2) {
      const elapsed = Math.max(0, now.getTime() - new Date(game.last_move_at).getTime());
      if (callerColor === 'w' && whiteTimeMs !== null) {
        whiteTimeMs = Math.max(0, whiteTimeMs - elapsed);
        if (whiteTimeMs === 0) {
          const winner = resolveTimeoutWinner(chess, 'w');
          const { data: flagged } = await admin
            .from('games')
            .update({ status: 'timeout', winner, white_time_ms: 0, draw_offered_by: null })
            .eq('id', game.id)
            .select('*')
            .single();
          return json(req, 200, { ok: true, game: flagged });
        }
        whiteTimeMs += tcSpec.incrementMs;
      } else if (callerColor === 'b' && blackTimeMs !== null) {
        blackTimeMs = Math.max(0, blackTimeMs - elapsed);
        if (blackTimeMs === 0) {
          const winner = resolveTimeoutWinner(chess, 'b');
          const { data: flagged } = await admin
            .from('games')
            .update({ status: 'timeout', winner, black_time_ms: 0, draw_offered_by: null })
            .eq('id', game.id)
            .select('*')
            .single();
          return json(req, 200, { ok: true, game: flagged });
        }
        blackTimeMs += tcSpec.incrementMs;
      }
    }

    let moved;
    try {
      moved = chess.move({ from: payload.from, to: payload.to, promotion: promo ?? 'q' });
    } catch {
      return json(req, 400, { ok: false, error: 'Illegaler Zug' });
    }
    if (!moved) {
      return json(req, 400, { ok: false, error: 'Illegaler Zug' });
    }

    const { status: nextStatus, winner: nextWinner } = evaluateStatus(chess);

    const { data: updated, error: updErr } = await admin
      .from('games')
      .update({
        fen: chess.fen(),
        pgn: chess.pgn(),
        turn: chess.turn(),
        status: nextStatus,
        winner: nextWinner,
        white_time_ms: whiteTimeMs,
        black_time_ms: blackTimeMs,
        last_move_at: nextStatus === 'playing' ? now.toISOString() : null,
        last_move_from: moved.from,
        last_move_to: moved.to,
        draw_offered_by: null,
      })
      .eq('id', game.id)
      .eq('turn', callerColor)
      .eq('status', 'playing')
      .select('*')
      .single();

    if (updErr || !updated) {
      return json(req, 409, { ok: false, error: 'Konflikt beim Speichern des Zuges' });
    }
    return json(req, 200, { ok: true, game: updated });
  }

  // 6. RESIGN
  if (action === 'resign') {
    if (game.status !== 'playing') {
      return json(req, 409, { ok: false, error: 'Partie ist bereits beendet' });
    }
    const { data: updated } = await admin
      .from('games')
      .update({
        status: 'resigned',
        winner: callerColor === 'w' ? 'b' : 'w',
        draw_offered_by: null,
      })
      .eq('id', game.id)
      .eq('status', 'playing')
      .select('*')
      .single();
    return json(req, 200, { ok: true, game: updated ?? game });
  }

  // 7. OFFER DRAW
  if (action === 'offer_draw') {
    if (game.status !== 'playing') {
      return json(req, 409, { ok: false, error: 'Partie ist bereits beendet' });
    }
    const { data: updated } = await admin
      .from('games')
      .update({ draw_offered_by: callerColor })
      .eq('id', game.id)
      .select('*')
      .single();
    return json(req, 200, { ok: true, game: updated ?? game });
  }

  // 8. RESPOND TO DRAW
  if (action === 'respond_draw') {
    if (game.status !== 'playing' || !game.draw_offered_by) {
      return json(req, 409, { ok: false, error: 'Kein aktives Remis-Angebot' });
    }
    if (game.draw_offered_by === callerColor) {
      return json(req, 403, { ok: false, error: 'Eigenes Angebot kann nicht angenommen werden' });
    }
    const accept = Boolean(payload.accept);
    const { data: updated } = await admin
      .from('games')
      .update(
        accept
          ? { status: 'draw_agreement', winner: 'draw', draw_offered_by: null }
          : { draw_offered_by: null }
      )
      .eq('id', game.id)
      .select('*')
      .single();
    return json(req, 200, { ok: true, game: updated ?? game });
  }

  // 9. CLAIM TIMEOUT
  if (action === 'claim_timeout') {
    if (game.status !== 'playing' || !game.last_move_at) {
      return json(req, 200, { ok: true, game });
    }
    const chessForTimeout = new Chess();
    if (game.pgn && game.pgn.trim()) {
      chessForTimeout.loadPgn(game.pgn);
    } else {
      chessForTimeout.load(game.fen);
    }
    if (chessForTimeout.history().length < 2) {
      return json(req, 200, { ok: true, game });
    }
    const elapsed = Math.max(0, Date.now() - new Date(game.last_move_at).getTime());
    const activeTime = game.turn === 'w' ? game.white_time_ms : game.black_time_ms;
    if (activeTime === null || elapsed < activeTime) {
      return json(req, 200, { ok: true, game });
    }
    const winner = resolveTimeoutWinner(chessForTimeout, game.turn === 'w' ? 'w' : 'b');
    const patch =
      game.turn === 'w'
        ? { status: 'timeout', winner, white_time_ms: 0, draw_offered_by: null }
        : { status: 'timeout', winner, black_time_ms: 0, draw_offered_by: null };
    const { data: updated } = await admin
      .from('games')
      .update(patch)
      .eq('id', game.id)
      .eq('status', 'playing')
      .select('*')
      .single();
    return json(200, { ok: true, game: updated ?? game });
  }

  // 10. REMATCH
  if (action === 'rematch') {
    if (game.status === 'playing' || game.status === 'waiting') {
      return json(req, 409, { ok: false, error: 'Partie läuft noch' });
    }
    if (game.rematch_game_id) {
      return json(req, 200, { ok: true, game });
    }
    if (game.rematch_requested_by && game.rematch_requested_by !== userId) {
      const tc = game.time_control as TimeControlId;
      const spec = TIME_CONTROLS[tc] ?? TIME_CONTROLS['5+0'];
      const { data: newGame } = await admin
        .from('games')
        .insert({
          room_code: randomRoomCode(),
          // Farben tauschen für die Revanche
          white_player_id: game.black_player_id,
          black_player_id: game.white_player_id,
          time_control: tc,
          white_time_ms: spec.initialMs,
          black_time_ms: spec.initialMs,
          status: 'playing',
        })
        .select('*')
        .single();

      const { data: updatedOld } = await admin
        .from('games')
        .update({ rematch_game_id: newGame?.id ?? null })
        .eq('id', game.id)
        .select('*')
        .single();
      return json(req, 200, { ok: true, game: updatedOld ?? game });
    }

    const { data: updated } = await admin
      .from('games')
      .update({ rematch_requested_by: userId })
      .eq('id', game.id)
      .select('*')
      .single();
    return json(req, 200, { ok: true, game: updated ?? game });
  }

  return json(req, 400, { ok: false, error: `Unknown action: ${action}` });
});
