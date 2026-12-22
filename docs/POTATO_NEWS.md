# Potato News — game design

Id in code: `potato-news`. Title shown to players: «Потато ньюз». This
document is the source of truth for the game's rules, screens
and implementation plan; keep it in sync with the code.

## Pitch

The players are reporters of a tabloid. First every player gives a short
interview on their phone, answering harmless questions about themselves
without knowing what the answers are for. The server cuts all answers into
words and deals each player a hand of words written by the others. With these
words (plus a few unlimited glue words) the players lay out tabloid headlines
for a given section of the paper. The screen prints and reads every headline
aloud, everyone votes for the best one, and at the end of the game the winning
headlines are typeset into the front page of the issue.

The fun comes from two places: the absurd material players write before they
know how it will be used, and the struggle to say something with somebody
else's words. Ignoring the question in the interview is not a bug but a
strategy: a weird answer becomes weird words in other players' hands.

## Rules at a glance

- 3–8 players, one shared screen. Players use their phones only.
- A game has 3 rounds by default (2–4 in lobby settings). The last round is
  the front page: a bigger hand and double points.
- Each round: **interview → layout → printing → press → vote → round result →
  standings**.
- Points go to the author of a headline for every vote it gets, and, in a
  smaller share, to every player whose words the headline used ("sources").
- The game ends with the front page of the issue: all winning headlines with
  their authors and sources, next to the final standings.
- New players learn the rules from a voiced tutorial woven into the first
  round. The captain turns it off in the lobby or skips it during the game.

## Round flow

Typical durations for 6 players. Every deadline is owned by the server, as in
the quiz (`docs/GAME_PROTOCOL.md`).

| Phase        | Duration               | Screen                                              | Phone                                     |
| ------------ | ---------------------- | --------------------------------------------------- | ----------------------------------------- |
| intro        | 6 s (first round only) | Masthead, three lines of rules                      | "You are a reporter…", look at the screen |
| interview    | 60 s (setting)         | "Даём интервью", chips of players who are done      | Questions one at a time, a text field     |
| layout       | 90 s (setting)         | The section and its lead-in, chips of who submitted | The headline composer                     |
| printing     | ~3 s                   | Printing press transition                           | "Смотри на экран"                         |
| press        | ~5 s per headline      | One headline at a time, read aloud                  | "Смотри на экран", own headline marked    |
| vote         | 25 s                   | All headlines numbered, chips of who voted          | List of the other headlines, one vote     |
| round result | ~12 s                  | Votes, authors, words tinted by their sources       | Points gained, split author / source      |
| standings    | 5 s                    | Standings, as in the quiz                           | Own rank and score                        |

With the tutorial on, its `welcome` step takes the place of the intro, and a
`tutorial` step comes before the first interview, layout, vote and result and
before the final round (see Tutorial).

A round takes about 4 minutes with 6 players; a default game about 13–15
minutes, plus about a minute of tutorial. Interview, layout and vote end early once every eligible connected
player is done.

### 1. Interview

Each player answers **2 questions** (the same number for everyone, different
questions per player) within the interview deadline. Questions come from the
game's question list (see Content). A question may contain `{player}`, which
is replaced with the name of another random player in the room:
«Что {player} прячет в холодильнике?». This makes the material personal and
the headlines about each other.

- Answer: free text, at most 80 characters, one answer per question. Sent
  answers are final; the phone moves to the next question.
- An unsent non-empty text is sent automatically at the deadline (the phone
  keeps it in the player's draft, like the quiz's `pick`).
- The screen never shows the questions or the answers: the material stays
  secret until it appears as words.

### 2. Dealing the hands

When the interview ends, the server turns answers into words and deals hands.

**Tokenizing.** Lower-case the text, split on whitespace and punctuation, keep
inner hyphens (`кое-что`), drop quotes and emoji, keep numbers as words. Drop
words longer than 20 characters and words from the glue list (they are always
available anyway). Every word remembers its **source** (the player who wrote
it).

**Dealing.** Each player gets a hand of **12 words** (16 in the final round):

- only words written by other players, never their own;
- taken round-robin across the other sources, so every player's material
  reaches every hand;
- no duplicate word within one hand; the same word may land in several hands
  (two headlines fighting over one strange word is fun);
- from round 2 on, up to **2 words of the previous round's winning headline**
  are mixed in ("from the archive"); their source stays the original writer;
- if the pool is too small (short or missing answers), the hand is filled
  from the **reserve words**, a list of funny words in the content with no
  player as their source.

### 3. Layout (the composer)

The screen shows the round's **section** and, optionally, its **lead-in**:
«НАУКА · Учёные доказали, что …», «СПОРТ», «СРОЧНО». Sections come from the
game's rubric list. The section is announced only now, after the interview.

The phone composer, from top to bottom:

1. The section and lead-in, the timer.
2. The headline being built: a row of tiles that wraps.
3. The hand: 12 word tiles; a tile used in the headline is dimmed.
4. Glue words: an unlimited row (see below), scrolled horizontally.
5. Punctuation: `,` `!` `?` `:` `—` `…`, unlimited.
6. "Сдать в печать" (submit).

Interaction:

- Tap a hand, glue or punctuation tile to append it to the headline. Each hand
  word can be used once; glue and punctuation any number of times.
- Tap a tile in the headline to remove it. Drag a tile to move it to a new
  place.
- Words are used as written: endings cannot be changed (see "Changing the
  ending" under Later).
- The phone buzzes when the layout starts and once more 10 s before the end.
  When time is up the composer gives way to a message (and the headline, if
  any): a printable draft goes to print by itself.
- A headline needs 2–14 tiles and at least one hand word; its text is at most
  90 characters.
- The draft is sent to the server as the player edits it (debounced), so a
  reconnecting phone gets it back and a valid non-empty draft is submitted
  automatically at the deadline.
- After submitting, the headline is locked; the phone shows the player's
  headline and waits.

**Glue words** (fixed list in the protocol package for the MVP): и, а, но,
или, в, на, с, по, за, из, у, к, о, от, до, для, без, под, не, ни, что, как,
это, был, была, были, стал, стала, всё, очень, снова, уже, вдруг, теперь,
опять, даже.

Display: the screen and the front page print headlines in upper case in the
display font, so capitals inside a word do not matter. The lead-in is part of
the headline (it is printed and read aloud before the player's words).

### 4. Printing and press

`printing` is a short transition (a printing press animation, a sound) that
covers speech synthesis for all headlines (see Voice). Then `press` shows the
headlines one by one in random order as newspaper clippings, anonymously. Each
is read aloud by the announcer voice; the next one comes after the audio
duration plus 1 s, at least 4 s per headline. Without voice (setting off, or
the speech service unavailable) each headline stays 5 s.

Players who submitted nothing are skipped. The mascot holds a newspaper and
reads it aloud (its `read` mood: eyes running along the lines, the mouth
moving with the speech).

On the screen, printing shows a press: rollers turning and sheets running out
of it, with a mechanical ka-chunk sound. In the round result the main story's
stamp lands a second after the headlines, with a thud.

### 5. Vote

All headlines stay on the screen, numbered, in two columns. Each phone lists
the other players' headlines (never the player's own) and the player taps one
to vote; the vote is final. Players who did not submit a headline still vote.
Players present when the vote started may vote; late joiners wait. The vote
ends after 25 s or when every eligible connected player has voted.

With 3 players each player chooses between the two other headlines; that is
enough.

### 6. Round result and scoring

The screen reveals votes per headline (voter chips), the author's name, and
tints every hand word with the colour of its source player (`colorIndex` from
the room). The headline with the most votes becomes the **main story** of the
round, with a stamp. Then the standings, as in the quiz.

Scoring per round:

| What                                                      | Points               |
| --------------------------------------------------------- | -------------------- |
| Author, per vote received                                 | 100                  |
| Source, per vote received by a headline using their words | 30 per source player |
| Main story of the round (most votes, ties share it)       | +100 to the author   |
| Final round                                               | all of the above ×2  |

A source earns at most once per vote, however many of their words the
headline uses; the reserve words have no source. Authors are never sources of
their own headline (their own words are never in their hand). Votes received
while the voter has left do not disappear. A player who left keeps their
points in the standings (marked as left), as in the quiz.

The split is deliberate: composing matters most, but writing funny raw
material in the interview pays off too.

### 7. Final round: the front page

The last round works the same way with a 16-word hand (including archive
words), the fixed section «ГЛАВНАЯ НОВОСТЬ», a longer layout time (+30 s) and
double points.

### 8. The issue (end of game)

The final screen is the front page of the issue:

- masthead «Потато ньюз» under the motto «Самая честная газета в мире», and
  a line with the issue number, the date and the price («1 картошка»). The
  game stores every finished game as an issue (`potato_news.issues`, which
  also prepares the later public issue page); the number appears a moment
  after the page, and «Свежий выпуск» stands in if storing failed;
- the main story of the final round in large type across the top, with a
  byline: «Автор: Аня · Источники: Боря, Вика»;
- the main stories of the earlier rounds as columns, with their sections and
  bylines (three columns name only the author: sources do not fit). Every
  headline shrinks until it fits its space rather than being cut off;
- a narrow column «Редакция» with the final standings and two titles:
  «Главный редактор» (most points) and «Лучший источник» (most source
  points over the game).

The phone shows the player's rank, score and titles. Saving the front page as
a picture and a public link to an issue are later steps (see Later).

## Tutorial

New players learn the game while playing the first round, not from a wall of
rules up front. Each rule is told right before it matters, aloud, by the
announcer voice; the mascot "talks" while it plays.

**Steps.** With the `tutorial` setting on, the game inserts a `tutorial` step
before these moments (only the first time each happens):

| Step        | Before                  | What it explains                                           |
| ----------- | ----------------------- | ---------------------------------------------------------- |
| `welcome`   | the intro (replaces it) | You are the newsroom of «Потато ньюз», you write the issue |
| `interview` | the first interview     | Answer however you like; the reason comes later            |
| `layout`    | the first layout        | Your hand is other people's words; build a headline        |
| `vote`      | the first vote          | Vote for the best headline, not your own                   |
| `scoring`   | the first round result  | Authors and sources both score, so write funny answers     |
| `final`     | the final round         | The main story: more words, double points                  |

The scripts first written for them (the spoken text; the screen shows a
shorter version of it). Both are edited in the admin panel (see Admin):

- `welcome`: «Добро пожаловать в редакцию «Потато ньюз»! Вы — корреспонденты
  самой честной газеты в мире. Сегодня вы выпустите номер, и все заголовки в
  нём напишете сами.»
- `interview`: «Сначала интервью. На телефонах появятся вопросы — отвечайте
  как хотите: честно, странно, невпопад. Зачем — узнаете позже.»
- `layout`: «Ваши ответы порезали на слова и перемешали. У каждого в руке —
  чужие слова. Соберите из них заголовок для рубрики на экране. Лишнее слово
  убирается нажатием, а перетаскиванием его можно передвинуть.»
- `vote`: «Номер в печати! Голосуйте за лучший заголовок. За свой — нельзя.»
- `scoring`: «Очки получает автор заголовка и каждый, чьи слова в нём
  оказались. Так что в интервью пишите посмешнее!»
- `final`: «Последний раунд — главная новость номера. Слов больше, очки
  удваиваются.»

**Screen.** A title, one to three short lines and a small demo animation
(for `layout`: word tiles flying from a hand into a headline; for `scoring`: a
headline with words tinted by player colours), the mascot in a talking pose.
A step lasts the audio duration plus 1.5 s, or 8 s without voice.

**Phone.** The step's short text and «Слушаем правила». The captain's phone
also has «Дальше» (end this step now) and «Пропустить обучение» (skip every
remaining step). Skipping is the captain's call only; everyone else
waits.

**Captain.** Games do not know the captain today: core's `start` and
`players` commands carry the roster without roles. Core adds `captainId`
(nullable) to both commands, documented in `docs/GAME_PROTOCOL.md`; it is a
backward-compatible field the quiz ignores. When the captain leaves, core
passes the role on and the next `players` command names the new captain.

**Admin.** «Обучение» (`/admin/potato-news/tutorial`) has a card per step:
the title and up to three lines for the screen and phones, the script for the
voice, and an «В игре» switch (a step switched off is never told; with the
`welcome` off the game opens with the intro). The steps themselves are fixed
in code; the seed file holds their first texts, and a step missing from
`potato_news.tutorial_steps` is added from it on every start.

**Voice.** What reads a step aloud, in order:

1. a recording uploaded on the step's card (any audio file the admin panel
   takes; the browser measures its duration before upload). The card warns
   when the script was changed after the recording was made, since the
   recording no longer matches it;
2. the site's voice reading the script. «Прослушать» on the card plays
   it. The game service asks for every script without a recording at start,
   after each edit and, for any still missing (the speech service was down),
   on every heartbeat, and keeps the answers in memory, so a step never waits
   for synthesis;
3. none: text only, 8 s.

With the `voice` setting off, steps are silent whatever they have.

## Players joining, leaving, reconnecting

Same platform rules as the quiz (`docs/PLAN.md`, "Late join"):

- A player joining mid-game starts with the lowest current score and plays
  from the next interview. During the current round they only watch; they may
  vote if they joined before the vote started.
- A player who leaves keeps their score; the words they already wrote stay in
  the other hands and still earn them source points. A player who comes back
  from the same browser returns to their seat.
- Drafts (interview text, headline) live on the server, so a phone that sleeps
  or reloads gets them back from its player view.
- Phases that end early wait only for eligible connected players. A player
  who drops out is still waited for 15 s (a reloaded page or a locked screen
  comes back quickly); after that the phase may end without them.

## Lobby settings

| id                  | type   | label             | range             | default |
| ------------------- | ------ | ----------------- | ----------------- | ------- |
| `rounds`            | number | Раунды            | 2–4               | 3       |
| `interviewDuration` | number | Время на интервью | 30–120 s, step 15 | 60      |
| `layoutDuration`    | number | Время на вёрстку  | 60–150 s, step 15 | 90      |
| `voice`             | toggle | Озвучка           | —                 | on      |
| `tutorial`          | toggle | Обучение          | —                 | on      |

`voice` covers both headlines and the tutorial.

There are no packs in the MVP, so the game has no `cards` setting.

## Content

Stored in the game's own Postgres schema `potato_news`, edited in the admin
panel (`/admin/potato-news/<section>`), seeded once from
`services/game-potato-news/seed/content.json` (`potato_news.seeds` remembers
it, so deleted content does not come back). Admin actions are in
`packages/protocol/src/games/potato-news-admin.ts`; the service reloads the
content after every change, so new games use it at once.

- **Questions** (`questions`): text up to 100 characters, may contain
  `{player}`; enabled flag. The admin panel adds several at once, one per
  line, skipping ones already in the list. With every question switched off
  the game asks «Расскажи что-нибудь о себе».
- **Sections** (`rubrics`): section name (upper case, up to 20 characters),
  optional lead-in (up to 40 characters), enabled flag. The final round's
  section is fixed and not part of the list; with every section switched
  off the regular rounds are «СРОЧНО».
- **Reserve words** (`reserve`): single words (letters, digits, inner
  hyphens; up to 20 characters, at most 500), edited as one text and saved
  whole.
- **Issues** (`issues`, written by the game, not edited): every finished game
  with its main stories, authors and sources; its id is the issue number.

A game draws questions and sections at random without repeats. Starting a
game needs at least 2 × players × rounds enabled questions (repeats are
allowed when there are fewer) and at least `rounds − 1` sections.

Seed examples.

Questions: «Что ты ел вчера на ужин?», «Опиши своего соседа тремя словами»,
«Чего ты боишься больше всего?», «Что {player} делает по выходным?», «Какая у
тебя суперспособность?», «Что ты скажешь инопланетянам при встрече?», «Как
прошло твоё утро?», «Что лежит у тебя в карманах?», «За что {player} попадёт
в рай?», «Опиши свой идеальный отпуск».

Sections: «СРОЧНО», «НАУКА · Учёные доказали, что», «СПОРТ», «ЗВЁЗДЫ ·
Светская хроника:», «ПОГОДА · Синоптики предупреждают:», «КРИМИНАЛ»,
«ЭКОНОМИКА · Курс рубля упал, потому что», «ЗДОРОВЬЕ · Врачи советуют»,
«ОБЪЯВЛЕНИЯ · Продам», «КУЛЬТУРА · В Большом театре».

No moderation in the MVP: players play with their friends, and the text never
leaves the room (except the stored game results). A swear filter toggle is an
open question.

## Voice

Headlines are read aloud on the screen by a speech service, so the screen
needs no TTS of its own and every TV sounds the same.

### Engine

[kokoro-ru](https://huggingface.co/zaakirio/kokoro-ru), a Russian
fine-tune of Kokoro-82M, male speaker **dima**. Chosen by ear in a bake-off
against Piper `ru_RU-ruslan-medium` (the first voice, now second), the
kokoro-ru female voices sveta and masha, and Canora vera: the female voices
sounded too synthetic.

Text goes through kokoro-ru's G2P: [RUAccent](https://github.com/Den4ikAI/ruaccent)
puts stress, ё and resolves homographs (мука/мука́, замок/замо́к), then the
text is respelled and phonemized by espeak-ng with the model's own
stress-aware data. kokoro-ru loads RUAccent in full (dictionary, rule engine,
stress-usage model), about 2.3 GB of RAM; we load it **light**
(`tiny_mode`, no dictionary, the full `turbo3.1` homograph model). On the
bake-off phrases the stresses were the same except on a few one-syllable
words, which then stay unstressed (кот, что) or get stressed (the о in «ни о
чём»).

Measured with 2 pinned cores: about 1.5 s per headline (Piper took 0.12 s),
the whole service peaks at about 1.2 GB of RAM, loading takes 20–30 s. Every
onnxruntime session, RUAccent's included, is limited to 2 intra-op threads;
with the default (one thread per host core) synthesis under a CPU limit was
several times slower.

Licences:

- kokoro-ru weights: OpenRAIL (use restrictions against harmful use, no
  restriction on commercial use); its G2P code: Apache-2.0. Voices come from
  the Dialogs corpus (studio, consented actors).
- RUAccent: code Apache-2.0 (installed from GitHub at a fixed commit, the
  PyPI wheel carries a different licence file), models MIT.
- espeak-ng and phonemizer: GPL-3.0. We run them unmodified inside our
  service and do not distribute it, which GPL allows.
- Credit, shown on the game's intro screen: «Голос: kokoro-ru (диктор dima)
  на основе Kokoro-82M, ударения RUAccent».

The engine and voice stay configuration of the speech service, not something
the games know about. The cache key includes the voice's name
(`kokoro-ru-dima`), so changing the voice re-synthesizes everything.

### Service `services/tts`

A platform service, not part of a game: later the mascot's lobby phrases can
use it too. Python, because the voice's runtime is Python; it has its own
Dockerfile (`infra/tts.Dockerfile`) with the models baked into the image at
pinned Hugging Face revisions. A test phrase is synthesized during the build,
offline and as the service's user, so a broken image does not build.
It talks only Redis and S3, like a game.

- **Jobs** are a Redis list (not pub/sub, so a request is not lost while the
  worker restarts): the client `LPUSH tts:jobs` a JSON
  `{ id, text, voice? }`; the worker `BRPOP`s it.
- The worker normalises the text (sentence case, collapse spaces, at most 400
  characters, enough for a tutorial script), computes the key `tts/<sha256(voice + text)>.mp3`, and if the
  object is not in S3 yet, synthesizes it, encodes MP3 64 kbit/s mono and
  uploads it. Identical texts are synthesized once, ever.
- **Replies** are published to `tts:done` as
  `{ id, ok: true, key, durationMs }` or `{ id, ok: false, error }`.
- One worker, sequential jobs, 2 threads. A full round of 8 headlines takes
  about 12 s; printing lasts 3 s, then each headline's turn (at least 4 s)
  gives the next one time to be ready. The game waits up to 30 s for a
  headline's speech (an admin preview 8 s, as core waits 10 s for a reply);
  speech that comes after its headline's turn is not played.
- Health: a heartbeat key `tts:alive` with a TTL, so callers can skip speech
  at once when the service is down.
- Compose: a `tts` service with a memory limit of 1.5 GB; also started by
  `npm run infra:up`, so `npm run dev` gets voice without Python on the host.

The schemas (`TtsJob`, `TtsResult`) live in `packages/protocol/src/tts.ts`;
`docs/GAME_PROTOCOL.md` gets a section "Speech" describing the contract for
any game.

### In the game

When the layout ends, the game service sends one job per headline (lead-in +
words) and moves to `printing`. Press starts when all replies arrived (but
not before 1.5 s, so the printing is seen) or after 3 s; a headline whose
audio is not ready by its turn is shown silently. The press view carries the
speech (`{ url, durationMs }`); the screen plays it on the effects bus, the
mascot moves its mouth, and the music goes down to a quarter
(`screenAudio.holdDuck(SPEECH_DUCK_LEVEL)`) for the whole press, not per
headline, so it does not pump between them. The quiz still fades the music
out completely for a question's sound.

## Protocol

The schemas live in `packages/protocol/src/games/potato-news.ts`
(`NewsInputSchema`, `NewsScreenViewSchema`, `NewsPlayerViewSchema`,
`NewsResultsSchema`), with the shared limits (hand sizes, headline length),
the glue words and punctuation, and `headlineText`, which prints a headline
as one line for the server and the web alike.

Inputs: `answer` and `answer-draft` (interview), `draft` and `submit`
(layout; tiles are `hand` with a `wordId` from the player's hand, `glue` or
`punct`), `vote`, and the captain's `tutorial` (`next` or `skip`).

Screen phases: `tutorial`, `intro`, `interview`, `layout`, `printing`, `press`, `vote`,
`result`, `standings`, `final`. Player phases: `tutorial` (with a `captain` flag), `intro`, `interview`,
`layout`, `watch` (printing, press and standings: look at the screen), `vote`,
`result`, `final`. As everywhere, every event carries the whole view and
absolute deadlines. Source ids are null in views until the `result` phase,
and hands carry no sources, so authorship cannot be read from the network.
The `press` and `tutorial` screen views carry `speech` (`{ url, durationMs }` or null).

Results (`finished`): standings and the issue's main stories with authors and
sources, stored by core in `core.game_sessions`.

## Architecture

| Part                              | What                                                                                                                                                                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `services/game-potato-news`       | Node + TypeScript, same layout as the quiz: `main.ts`, `manifest.ts`, `news-game.ts` (phases and timers), `words.ts` (tokenize, deal, print tiles), `scoring.ts`, `content.ts`, `admin.ts`, `tts.ts` (client of the speech service). Schema `potato_news`. |
| `services/tts`                    | Python worker with the Kokoro-ru voice, see Voice.                                                                                                                                                                                                         |
| `packages/protocol`               | `games/potato-news.ts`, `games/potato-news-admin.ts`, `tts.ts`.                                                                                                                                                                                            |
| `apps/web/src/games/potato-news/` | `PotatoNewsScreen.tsx`, `PotatoNewsPlayer.tsx`, the composer, the front page; added to `games/registry.ts`.                                                                                                                                                |
| `apps/web/src/admin/potato-news/` | Questions, sections, reserve words; added to `adminGames`.                                                                                                                                                                                                 |
| Infra                             | Both services in `compose.yaml`; the Node service's `package.json` in the Dockerfile COPY lists; `npm run dev` runs the new game service.                                                                                                                  |

Pure logic (tokenizing, dealing, validation of tiles,
scoring) lives in small modules with unit tests, separate from timers.

## Implementation stages

All stages go on the `potato-news` branch, which ships when the game is
done; `npm run check` and tests green at every stage.

1. **Engine and bare UI** — done. Protocol schemas, the game service with
   content read from `services/game-potato-news/seed/content.json`, all
   phases with timers, tokenizing, dealing with archive and reserve words,
   drafts that survive a reconnect and are sent at the deadline, voting,
   scoring, results with source tints, the front page and standings; a
   tap-only composer with glue and punctuation rows (tap a placed tile to
   remove it). Unit tests for the pure modules and the game loop,
   `npm run smoke:news`, and a Playwright test with a screen and three phones.
2. **Composer** — done. Drag to reorder (tap still removes), the time-up
   state, a buzz 10 s before the end, layout down to 320 px wide phones; a
   short grace time before a phase ends without a player who dropped out.
   Changing endings was built and taken out again: it made the composer
   harder to use (see Later).
3. **Content admin** — done. Migrations for questions, sections and reserve
   words; admin actions over the relay and three admin pages; seed import on
   first start; a Playwright test of the questions page.
4. **Voice** — done. `services/tts` (first Piper ruslan, then Kokoro-ru dima:
   2 threads, about 1.5 s a headline and 1.2 GB in Docker), its protocol and the "Speech" section of
   `docs/GAME_PROTOCOL.md`, compose and `infra:up`; the game's speech client,
   the `voice` setting; on the screen the headline plays on the effects bus,
   the mascot talks, the music stays at a quarter (`SPEECH_DUCK_LEVEL`) for
   the whole press, and the intro credits the voice.
5. **Tutorial** — done. `captainId` in core's commands; the `tutorial`
   setting; six steps woven into the first round, the captain's «Дальше» and
   «Пропустить обучение»; texts, scripts and recordings in the «Обучение»
   admin page with the site's voice as the fallback, synthesized ahead;
   layout and scoring demos on the screen, the mascot talking.
6. **The issue and polish** — done. Issues stored and numbered; the front
   page's newspaper look with headlines fitted to their columns; the
   mascot's reading pose; the printing press animation and sound; the stamp
   and its thud; a TV readability pass (no screen text under 26 px, bigger
   result headlines when few). Music is shared by all games and switched per
   game in the admin panel, so the game needs none of its own.

## Later

- **Changing the ending.** Russian words do not agree when mixed, so a player
  could change a word's ending, but not its root. Deferred: tried in stage 2,
  it made the composer harder to use (select a word, open an editor, type),
  and mismatched endings are part of the fun anyway. If it comes back:
  - The rule: the edited word keeps the original except its last two letters
    (words of up to 5 letters keep at least their first three letters), and
    then adds up to three letters; letters and digits only, lower case, inner
    hyphens allowed. Examples: `холодильник → холодильником`,
    `бабушка → бабушкой`, `пельмень → пельменем`, `счастливый → счастливым`,
    `кот → коты`.
  - One function in the protocol package (`isEndingEdit`), used by the phone
    and the server; a `hand` tile gets an optional `text` with the edited
    word; its source stays the writer.
  - The editor shows the kept part fixed and lets the player type only the
    rest, with live validation.
  - It needs a lighter way in than "select, then «Окончание»", for example a
    long press on a tile or a lobby setting that is off by default.

- Download the front page as a picture on the phone; a public page per issue
  (`/news/<id>`) to share.
- Themed editions (packs of questions and sections: New Year, office party),
  chosen as a `cards` setting in the lobby.
- An audience that votes without playing, for big parties.
- The mascot's lobby phrases read by the speech service.
- A voice effect for the announcer (pitch, a radio filter) in the screen's
  audio engine.

## Open questions

- A "one free word" per headline (typed by the player) as a lobby setting:
  more freedom, less of the core mechanic. Off for now.
- A swear filter toggle.
- Whether 8 players is the right maximum: the press phase grows by about 5 s
  per player.
