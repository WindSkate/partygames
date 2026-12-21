-- Tutorial steps: the texts and recordings of each step, edited in the admin
-- panel. The steps themselves are fixed in code; seed/content.json fills in
-- every missing step on start, so rows are never deleted, only switched off.
create table potato_news.tutorial_steps (
  step text primary key
    check (step in ('welcome', 'interview', 'layout', 'vote', 'scoring', 'final')),
  title text not null check (char_length(title) between 1 and 40),
  -- Screen text, one line per line.
  text text not null check (char_length(text) between 1 and 200),
  -- Read aloud by the site's voice unless a recording is uploaded.
  script text not null check (char_length(script) between 1 and 400),
  enabled boolean not null default true,
  -- An uploaded recording, its duration and the script it was made for.
  audio_key text,
  audio_duration_ms integer check (audio_duration_ms > 0),
  audio_script text,
  check ((audio_key is null) = (audio_duration_ms is null)),
  updated_at timestamptz not null default now()
);
