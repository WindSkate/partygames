-- Background music of the shared screen, one library for every game, managed
-- in the admin panel. `lobby` tracks play in the lobby and on the results
-- screen, `game` tracks while a game runs.
create table core.music_tracks (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 120),
  media_key text not null,
  role text not null check (role in ('lobby', 'game')),
  enabled boolean not null default true,
  -- Beats per minute, detected on upload and editable; null when unknown.
  bpm real check (bpm is null or bpm between 40 and 250),
  created_at timestamptz not null default now()
);

-- Whether a game plays music in its lobby and while it runs. A game without a
-- row plays both.
create table core.game_music (
  game_id text primary key,
  lobby boolean not null default true,
  game boolean not null default true
);

-- The music used to belong to the quiz: bring its tracks over once. The quiz's
-- table stays until a later migration of the quiz drops it.
do $$
begin
  if to_regclass('quiz.music_tracks') is not null then
    insert into core.music_tracks (title, media_key, role, enabled, bpm, created_at)
    select left(title, 120), media_key, role, enabled, bpm, created_at
    from quiz.music_tracks
    order by created_at, id;
  end if;
end
$$;
