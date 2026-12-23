-- Mitternachts-Salon Schach: Schema & strenge Row-Level-Security (RLS)
-- WICHTIG: Clients dürfen Spielstände NIEMALS direkt ändern.
-- Alle Züge, Uhren, Raum-Erstellungen und Matchmaking laufen ausschließlich
-- über die Supabase Edge Function "chess-action" mit dem Service-Role-Key.

create extension if not exists pgcrypto;

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (char_length(room_code) between 4 and 10),
  white_player_id uuid references auth.users(id) on delete set null,
  black_player_id uuid references auth.users(id) on delete set null,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn text not null default '',
  turn text not null default 'w' check (turn in ('w', 'b')),
  status text not null default 'waiting' check (
    status in (
      'waiting',
      'playing',
      'checkmate',
      'stalemate',
      'draw_threefold',
      'draw_fifty',
      'draw_insufficient',
      'draw_agreement',
      'resigned',
      'timeout'
    )
  ),
  winner text check (winner is null or winner in ('w', 'b', 'draw')),
  result_reason text,
  time_control text not null check (time_control in ('1+0', '3+2', '5+0', '10+0', 'unlimited')),
  white_time_ms integer check (white_time_ms is null or white_time_ms >= 0),
  black_time_ms integer check (black_time_ms is null or black_time_ms >= 0),
  last_move_at timestamptz,
  last_move_from text,
  last_move_to text,
  draw_offered_by text check (draw_offered_by is null or draw_offered_by in ('w', 'b')),
  rematch_requested_by uuid references auth.users(id) on delete set null,
  rematch_game_id uuid references public.games(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_games_room_code on public.games (room_code);
create index if not exists idx_games_white_player on public.games (white_player_id);
create index if not exists idx_games_black_player on public.games (black_player_id);
create index if not exists idx_games_status on public.games (status);

create table if not exists public.matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  time_control text not null check (time_control in ('1+0', '3+2', '5+0', '10+0', 'unlimited')),
  created_at timestamptz not null default now()
);

create index if not exists idx_matchmaking_tc_created on public.matchmaking_queue (time_control, created_at);

-- Automatischer updated_at-Trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_games_updated_at on public.games;
create trigger trg_games_updated_at
  before update on public.games
  for each row execute function public.set_updated_at();

-- Row Level Security aktivieren
alter table public.games enable row level security;
alter table public.matchmaking_queue enable row level security;

-- Lesezugriff nur für die beiden beteiligten Spieler der Partie
drop policy if exists "games_select_participants" on public.games;
create policy "games_select_participants"
  on public.games
  for select
  to authenticated
  using (auth.uid() = white_player_id or auth.uid() = black_player_id);

-- Keine INSERT-, UPDATE- oder DELETE-Policies für Clients!
-- Änderungen sind ausschließlich über die Edge Function (service_role) erlaubt.

drop policy if exists "queue_select_own" on public.matchmaking_queue;
create policy "queue_select_own"
  on public.matchmaking_queue
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Realtime-Publication aktivieren (damit beide Spieler Updates sofort erhalten)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'games'
  ) then
    alter publication supabase_realtime add table public.games;
  end if;
end;
$$;
