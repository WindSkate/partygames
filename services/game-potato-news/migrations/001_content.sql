-- Content of Potato News, edited in the admin panel and seeded once from
-- seed/content.json (see `seeds`).

-- Interview questions; `{player}` stands for another player's name.
create table potato_news.questions (
  id bigint generated always as identity primary key,
  text text not null check (char_length(text) between 1 and 100),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Newspaper sections of the regular rounds, with an optional lead-in that
-- starts the headline. The final round's section is fixed in code.
create table potato_news.rubrics (
  id bigint generated always as identity primary key,
  section text not null check (char_length(section) between 1 and 20),
  lead_in text check (lead_in is null or char_length(lead_in) between 1 and 40),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Words that fill a hand when the players wrote too little.
create table potato_news.reserve_words (
  word text primary key check (char_length(word) between 1 and 20)
);

-- Seed files already imported, so content deleted in the admin panel does
-- not come back on the next start.
create table potato_news.seeds (
  name text primary key,
  applied_at timestamptz not null default now()
);
