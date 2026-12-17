-- History of finished games, written by core when a game reports `finished`.
create table core.game_sessions (
  id bigint generated always as identity primary key,
  room_code text not null,
  game_id text not null,
  players jsonb not null,
  settings jsonb not null,
  results jsonb not null,
  started_at timestamptz not null,
  finished_at timestamptz not null default now()
);

create index game_sessions_finished_at_idx on core.game_sessions (finished_at desc);
