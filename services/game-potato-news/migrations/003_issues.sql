-- Every finished game is an issue of the newspaper; its id is the issue
-- number printed on the front page (and, later, the address of its page).
create table potato_news.issues (
  id bigint generated always as identity primary key,
  room_code text not null,
  -- NewsResults: the standings and the main stories with authors and sources.
  results jsonb not null,
  published_at timestamptz not null default now()
);
