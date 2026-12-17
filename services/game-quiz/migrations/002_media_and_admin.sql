-- Media in questions (S3 keys, served under /media/<key>) and edit tracking for the admin panel.
alter table quiz.questions
  add column image_key text,
  add column audio_key text;

alter table quiz.packs
  add column updated_at timestamptz not null default now();
