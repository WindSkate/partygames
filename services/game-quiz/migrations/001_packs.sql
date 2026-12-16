-- Question packs. A pack's slug is stable; seed packs are inserted once by slug.
create table quiz.packs (
  id bigint generated always as identity primary key,
  slug text not null unique,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table quiz.questions (
  id bigint generated always as identity primary key,
  pack_id bigint not null references quiz.packs (id) on delete cascade,
  position integer not null,
  text text not null,
  options text[] not null check (cardinality(options) = 4),
  correct_index smallint not null check (correct_index between 0 and 3),
  unique (pack_id, position)
);
