-- Phrases the mascot says in the lobby, written in the admin panel.
create table core.mascot_phrases (
  id bigint generated always as identity primary key,
  text text not null check (char_length(text) between 1 and 80),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
