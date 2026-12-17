-- Background music of the quiz, managed in the admin panel. `lobby` tracks play
-- in the lobby and on the results screen, `game` tracks during the game.
create table quiz.music_tracks (
  id bigint generated always as identity primary key,
  title text not null,
  media_key text not null,
  role text not null check (role in ('lobby', 'game')),
  enabled boolean not null default true,
  -- Beats per minute, detected on upload and editable; null when unknown.
  bpm real check (bpm is null or bpm between 40 and 250),
  created_at timestamptz not null default now()
);
