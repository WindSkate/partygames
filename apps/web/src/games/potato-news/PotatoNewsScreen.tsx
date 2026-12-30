import {
  NewsScreenViewSchema,
  TTS_VOICE_CREDIT,
  type NewsHeadline,
  type NewsScreenView,
  type NewsStanding,
  type NewsStory,
  type NewsResultHeadline,
  type PlayerPublic,
} from '@freepotato/protocol';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SPEECH_DUCK_LEVEL, screenAudio } from '../../audio/engine.ts';
import { playSound } from '../../audio/sfx.ts';
import { useCountdown } from '../../lib/clock.ts';
import { useBackdrop, type BackdropLook } from '../../tv/backdrop.ts';
import { plural, pointsWord } from '../../lib/plural.ts';
import { Mascot } from '../../ui/Mascot.tsx';
import { playerColor } from '../../ui/playerColors.ts';
import type { GameScreenProps } from '../registry.ts';
import { HeadlineText } from './HeadlineText.tsx';

const votesWord = (count: number) => plural(count, ['голос', 'голоса', 'голосов']);

/** Potato News on the shared screen. Laid out inside the 1920×1080 stage, below the room header. */
/** The newspaper page behind the game shifts with it, always out from under the text. */
const BACKDROPS: Record<NewsScreenView['phase'], BackdropLook> = {
  tutorial: 'page-writing',
  intro: 'page-writing',
  interview: 'page-writing',
  layout: 'page-writing',
  printing: 'page-press',
  press: 'page-press',
  vote: 'page-press',
  result: 'page-result',
  standings: 'page-writing',
  final: 'page-front',
};

export default function PotatoNewsScreen({ view }: GameScreenProps) {
  const parsed = NewsScreenViewSchema.safeParse(view);
  usePressDuck(parsed.success ? parsed.data : null);
  useBackdrop(parsed.success ? BACKDROPS[parsed.data.phase] : undefined);
  if (!parsed.success) {
    return <p className="px-[72px] text-[40px] text-chalk/80">Игра загружается…</p>;
  }
  const state = parsed.data;
  const key =
    state.phase === 'tutorial'
      ? `tutorial-${state.step}`
      : state.phase === 'press'
        ? `press-${String(state.round)}-${String(state.index)}`
        : 'round' in state
          ? `${state.phase}-${String(state.round)}`
          : state.phase;
  return (
    <div key={key} className="h-full motion-safe:animate-enter">
      <NewsSounds state={state} />
      <Phase state={state} />
    </div>
  );
}

/**
 * Keeps the music low under the announcer for the whole press (and a run of
 * tutorial steps), not per phrase, so it does not pump up and down between
 * them; back up after.
 */
function usePressDuck(state: NewsScreenView | null) {
  const release = useRef<(() => void) | null>(null);
  const pressing = state?.phase === 'press' || state?.phase === 'tutorial';
  const voiced = (state?.phase === 'press' || state?.phase === 'tutorial') && state.speech !== null;
  useEffect(() => {
    if (voiced && !release.current) release.current = screenAudio.holdDuck(SPEECH_DUCK_LEVEL);
    if (!pressing && release.current) {
      release.current();
      release.current = null;
    }
  }, [pressing, voiced]);
  useEffect(
    () => () => {
      release.current?.();
      release.current = null;
    },
    [],
  );
}

/** Mounted once per step, so mounting plays the step's sound. */
function NewsSounds({ state }: { state: NewsScreenView }) {
  const { phase } = state;
  const deadline = 'deadline' in state ? state.deadline : null;
  const timed = phase === 'interview' || phase === 'layout' || phase === 'vote';
  const seconds = Math.ceil(useCountdown(timed ? deadline : null) / 1000);
  const done =
    state.phase === 'interview'
      ? state.done.length
      : state.phase === 'layout'
        ? state.submitted.length
        : state.phase === 'vote'
          ? state.voted.length
          : 0;
  const doneBefore = useRef(done);

  useEffect(() => {
    if (phase === 'interview' || phase === 'layout' || phase === 'vote') playSound('question');
    else if (phase === 'printing') playSound('press');
    else if (phase === 'press') playSound('answer');
    else if (phase === 'result') {
      playSound('reveal');
      playSound('stamp');
    } else if (phase === 'standings') playSound('standings');
    else if (phase === 'final') playSound('fanfare');
  }, [phase]);

  useEffect(() => {
    if (done > doneBefore.current) playSound('answer');
    doneBefore.current = done;
  }, [done]);

  useEffect(() => {
    if (timed && seconds >= 1 && seconds <= 5) playSound('tick');
  }, [timed, seconds]);

  return null;
}

function Phase({ state }: { state: NewsScreenView }) {
  switch (state.phase) {
    case 'tutorial':
      return <Tutorial state={state} />;
    case 'intro':
      return <Intro rounds={state.rounds} voice={state.voice} deadline={state.deadline} />;
    case 'interview':
      return (
        <Waiting
          round={state}
          title="Интервью"
          text="Отвечайте на вопросы на телефонах. Как угодно: честно, странно, невпопад."
          deadline={state.deadline}
          durationMs={state.durationMs}
          players={state.players}
          done={state.done}
          doneLabel="Ответили"
        />
      );
    case 'layout':
      return (
        <Waiting
          round={state}
          title="Вёрстка"
          text="Соберите заголовок из чужих слов на телефоне."
          deadline={state.deadline}
          durationMs={state.durationMs}
          players={state.players}
          done={state.submitted}
          doneLabel="Сдали"
        >
          <Section section={state.section} leadIn={state.leadIn} final={state.final} big />
        </Waiting>
      );
    case 'printing':
      return <Printing section={state.section} />;
    case 'press':
      return <Press state={state} />;
    case 'vote':
      return <Vote state={state} />;
    case 'result':
      return <Result state={state} />;
    case 'standings':
      return (
        <Standings
          title={`Раунд ${String(state.round + 1)} из ${String(state.rounds)}`}
          standings={state.standings}
        />
      );
    case 'final':
      return <FrontPage state={state} />;
  }
}

function Masthead({ size }: { size: 'big' | 'small' }) {
  return (
    <div className="flex flex-col items-start">
      <div
        className={`w-full border-chalk ${size === 'big' ? 'border-t-[10px]' : 'border-t-[6px]'}`}
      />
      <h1
        className={`font-display leading-none font-extrabold tracking-tight text-butter ${
          size === 'big' ? 'py-6 text-[148px]' : 'py-3 text-[72px]'
        }`}
      >
        ПОТАТО НЬЮЗ
      </h1>
      <div
        className={`w-full border-chalk ${size === 'big' ? 'border-t-[4px]' : 'border-t-[3px]'}`}
      />
    </div>
  );
}

function Intro({ rounds, voice, deadline }: { rounds: number; voice: boolean; deadline: number }) {
  const seconds = Math.ceil(useCountdown(deadline) / 1000);
  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden px-[72px] pb-[96px]">
      <Mascot className="absolute right-[120px] bottom-[48px] w-[420px]" />
      <div className="max-w-[1300px]">
        <Masthead size="big" />
      </div>
      <p className="mt-10 max-w-[1150px] text-[44px] leading-snug">
        Вы — корреспонденты самой честной газеты в мире. Дайте интервью, соберите заголовки из чужих
        слов и проголосуйте за лучший.
      </p>
      <p className="mt-8 text-[40px] text-chalk/80">
        Раундов: {rounds}. Начинаем через{' '}
        <span className="font-display font-bold text-butter tabular-nums">
          {Math.max(seconds, 1)}
        </span>
      </p>
      {voice && (
        <p className="absolute bottom-[28px] left-[72px] text-[26px] text-chalk/70">
          {TTS_VOICE_CREDIT}
        </p>
      )}
    </div>
  );
}

function RoundLabel({ round }: { round: { round: number; rounds: number } }) {
  const final = round.round === round.rounds - 1;
  return (
    <span className="text-[32px] text-chalk/80">
      {final ? 'Финальный раунд' : `Раунд ${String(round.round + 1)} из ${String(round.rounds)}`}
    </span>
  );
}

/** The section of the paper: a red label and the lead-in. */
function Section({
  section,
  leadIn,
  final,
  big = false,
}: {
  section: string;
  leadIn: string | null;
  final: boolean;
  big?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span
        className={`rounded-[16px] border-[5px] border-ink bg-radish px-6 py-1 font-display font-extrabold text-ink ${
          big ? 'text-[56px]' : 'text-[32px]'
        }`}
      >
        {section}
      </span>
      {big && leadIn && (
        <span className="font-display text-[64px] leading-tight font-bold text-chalk">
          {leadIn} …
        </span>
      )}
      {big && final && (
        <span className="text-[36px] text-butter">Больше слов, очки удваиваются</span>
      )}
    </div>
  );
}

function Waiting({
  round,
  title,
  text,
  deadline,
  durationMs,
  players,
  done,
  doneLabel,
  children,
}: {
  round: { round: number; rounds: number };
  title: string;
  text: string;
  deadline: number;
  durationMs: number;
  players: PlayerPublic[];
  done: string[];
  doneLabel: string;
  children?: ReactNode;
}) {
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <div className="flex min-h-[72px] items-center justify-between gap-12">
        <RoundLabel round={round} />
        <Timer deadline={deadline} durationMs={durationMs} />
      </div>
      <div className="mt-8 flex min-h-0 flex-1 flex-col gap-10">
        <h1 className="font-display text-[110px] leading-none font-extrabold text-butter">
          {title}
        </h1>
        {children}
        <p className="max-w-[1250px] text-[44px] leading-snug">{text}</p>
      </div>
      <Mascot className="absolute right-[96px] bottom-[150px] w-[340px]" />
      <PlayerChips players={players} done={new Set(done)} label={doneLabel} />
    </div>
  );
}

function PlayerChips({
  players,
  done,
  label,
}: {
  players: PlayerPublic[];
  done: Set<string>;
  label: string;
}) {
  const count = players.filter((player) => done.has(player.id)).length;
  return (
    <div className="flex items-center gap-6">
      <span className="shrink-0 text-[30px] text-chalk/85">
        {label} {count} из {players.length}
      </span>
      <ul className="flex flex-wrap gap-3">
        {players.map((player) => (
          <li
            key={player.id}
            className={`rounded-full border-4 px-5 py-1 text-[28px] font-semibold ${
              done.has(player.id)
                ? 'border-ink text-ink motion-safe:animate-pop'
                : 'border-chalk/40 text-chalk/80'
            }`}
            style={
              done.has(player.id) ? { backgroundColor: playerColor(player.colorIndex) } : undefined
            }
          >
            {player.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Printing({ section }: { section: string }) {
  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-8 overflow-hidden pb-[72px]">
      <span className="font-display text-[48px] font-bold text-chalk/80">{section}</span>
      <h1 className="font-display text-[150px] leading-none font-extrabold text-butter motion-safe:animate-cheer">
        В печать!
      </h1>
      <div className="flex items-end gap-12">
        <PrintingPress />
        <Mascot mood="cheer" moves="calm" className="w-[220px]" />
      </div>
    </div>
  );
}

/** Rollers turning and fresh sheets running out of them. */
function PrintingPress() {
  return (
    <div className="relative h-[400px] w-[640px]" aria-hidden="true">
      <div
        className="absolute inset-x-[40px] top-[110px] bottom-0 overflow-hidden"
        style={{ maskImage: 'linear-gradient(to bottom, black 70%, transparent)' }}
      >
        {[0, 400, 800].map((delay) => (
          <div
            key={delay}
            className="absolute inset-x-[50px] top-0 h-full rounded-[6px] border-[5px] border-ink bg-chalk px-8 pt-6 motion-safe:animate-feed"
            style={{ animationDelay: `${String(delay)}ms` }}
          >
            <div className="mx-auto h-[26px] w-[70%] rounded-[4px] bg-ink" />
            <div className="mt-3 h-[5px] bg-ink" />
            <div className="mt-5 h-[16px] w-[38%] rounded-full bg-radish" />
            {['w-full', 'w-[86%]', 'w-[92%]', 'w-[64%]'].map((width) => (
              <div key={width} className={`mt-4 h-[12px] rounded-full bg-ink/40 ${width}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="absolute inset-x-0 top-0 flex h-[130px] items-center justify-center gap-5 rounded-[32px] border-[6px] border-chalk/25 bg-ink">
        {[0, 1, 2, 3].map((roller) => (
          <div
            key={roller}
            className="size-[92px] rounded-full border-[6px] border-ink bg-butter motion-safe:animate-roll"
            style={{
              backgroundImage:
                'linear-gradient(90deg, transparent 42%, var(--color-ink) 42% 58%, transparent 58%)',
              animationDirection: roller % 2 === 0 ? 'normal' : 'reverse',
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** A newspaper clipping: chalk paper, ink type, slightly askew. */
function Clipping({
  section,
  headline,
  tilt,
  size,
}: {
  section: string;
  headline: NewsHeadline;
  tilt: number;
  size: 'big' | 'medium' | 'small';
}) {
  return (
    <article
      className={`border-[6px] border-ink bg-chalk text-ink shadow-[0_14px_0_var(--color-ink)] ${
        size === 'big' ? 'rounded-[12px] px-16 py-12' : 'rounded-[10px] px-8 py-5'
      }`}
      style={{ transform: `rotate(${String(tilt)}deg)` }}
    >
      <p
        className={`border-b-[4px] border-ink font-display font-bold text-radish-dark ${
          size === 'big' ? 'mb-6 pb-3 text-[32px]' : 'mb-3 pb-1 text-[28px]'
        }`}
      >
        {section}
      </p>
      <h2
        className={`font-display leading-[1.12] font-extrabold ${
          size === 'big' ? 'text-[76px]' : size === 'medium' ? 'text-[44px]' : 'text-[34px]'
        }`}
      >
        <HeadlineText headline={headline} />
      </h2>
    </article>
  );
}

function Press({ state }: { state: Extract<NewsScreenView, { phase: 'press' }> }) {
  const tilt = state.index % 2 === 0 ? -1.5 : 1.2;
  const [speaking, setSpeaking] = useState(false);
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <div className="flex min-h-[72px] items-center justify-between">
        <RoundLabel round={state} />
        <span className="font-display text-[36px] font-bold text-chalk/80">
          Заголовок {state.index + 1} из {state.total}
        </span>
      </div>
      <div className="flex flex-1 items-center justify-center px-[80px]">
        <div className="max-w-[1500px] motion-safe:animate-pop">
          <Clipping section={state.section} headline={state.headline} tilt={tilt} size="big" />
        </div>
      </div>
      <Mascot
        mood="read"
        speaking={speaking}
        className="absolute bottom-[24px] left-[40px] w-[240px]"
      />
      {state.speech && <SpeechAudio src={state.speech.url} onSpeaking={setSpeaking} />}
    </div>
  );
}

/**
 * The announcer reads the headline once it appears, through the effects bus.
 * When the browser blocks sound, the screen's unlock prompt covers it and the
 * headline simply stays silent.
 */
function SpeechAudio({ src, onSpeaking }: { src: string; onSpeaking: (on: boolean) => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    screenAudio.connectEffect(element);
    element.play().catch(() => onSpeaking(false));
    return () => element.pause();
  }, [src, onSpeaking]);
  return (
    <audio
      ref={audio}
      src={src}
      preload="auto"
      data-testid="news-speech"
      onPlaying={() => onSpeaking(true)}
      onPause={() => onSpeaking(false)}
      onEnded={() => onSpeaking(false)}
    />
  );
}

/** A rule told aloud before the moment it explains; some steps show a little demo. */
function Tutorial({ state }: { state: Extract<NewsScreenView, { phase: 'tutorial' }> }) {
  const [speaking, setSpeaking] = useState(false);
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[72px]">
      <span className="font-display text-[32px] font-bold tracking-wide text-chalk/60 uppercase">
        Правила
      </span>
      <div className="flex flex-1 items-center gap-[64px]">
        <div className="flex max-w-[1150px] flex-col gap-8">
          <h1 className="font-display text-[104px] leading-[1.02] font-extrabold text-butter motion-safe:animate-pop">
            {state.title}
          </h1>
          <div className="flex flex-col gap-3 text-[46px] leading-snug">
            {state.lines.map((line, index) => (
              <p
                key={line}
                className="motion-safe:animate-slide"
                style={{ animationDelay: `${String(300 + index * 250)}ms` }}
              >
                {line}
              </p>
            ))}
          </div>
          {state.step === 'layout' && <LayoutDemo />}
          {state.step === 'scoring' && <ScoringDemo />}
        </div>
      </div>
      <Mascot
        speaking={speaking}
        moves="calm"
        // Mirrored to face the rules on its left, not away from them.
        className="absolute right-[96px] bottom-[48px] w-[380px] -scale-x-100"
      />
      <p className="absolute bottom-[28px] left-[72px] text-[28px] text-chalk/70">
        Капитан может пропустить на телефоне
      </p>
      {state.speech && <SpeechAudio src={state.speech.url} onSpeaking={setSpeaking} />}
    </div>
  );
}

/** Words fly from a hand into a headline. */
function LayoutDemo() {
  const words = ['бабушка', 'украла', 'дракона'];
  const hand = [
    'отпуск',
    ...words.slice(0, 1),
    'пятница',
    words[1] ?? '',
    'шаурма',
    words[2] ?? '',
  ];
  return (
    <div className="mt-4 flex flex-col gap-10" aria-hidden="true">
      <div className="flex min-h-[96px] items-center gap-4 rounded-[16px] border-4 border-dashed border-chalk/30 px-6">
        {words.map((word, index) => (
          <span
            key={word}
            className="rounded-[12px] bg-chalk px-5 py-2 font-display text-[40px] font-bold text-ink motion-safe:animate-fly"
            style={{ animationDelay: `${String(900 + index * 500)}ms` }}
          >
            {word}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {hand.map((word, index) => (
          <span
            key={`${word}-${String(index)}`}
            className={`rounded-[10px] px-4 py-1 text-[30px] font-semibold ${
              words.includes(word) ? 'bg-chalk/15 text-chalk/40' : 'bg-chalk/80 text-ink'
            }`}
          >
            {word}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A headline with its words in the colours of the players who wrote them. */
function ScoringDemo() {
  const players: PlayerPublic[] = [
    { id: 'p1', name: 'Аня', colorIndex: 0, connected: true },
    { id: 'p2', name: 'Боря', colorIndex: 1, connected: true },
    { id: 'p3', name: 'Вера', colorIndex: 2, connected: true },
  ];
  const headline: NewsHeadline = {
    id: 'demo',
    leadIn: null,
    words: [
      { text: 'бабушка', punct: false, sourceId: 'p1' },
      { text: 'украла', punct: false, sourceId: 'p2' },
      { text: 'дракона', punct: false, sourceId: 'p3' },
    ],
  };
  return (
    <div className="mt-4 flex flex-col gap-5 motion-safe:animate-pop" aria-hidden="true">
      <p className="font-display text-[64px] leading-tight font-extrabold">
        <HeadlineText headline={headline} players={players} />
      </p>
      <div className="flex gap-6 text-[30px]">
        {players.map((player, index) => (
          <span
            key={player.id}
            className="rounded-full px-5 py-1 font-semibold text-ink motion-safe:animate-pop"
            style={{
              backgroundColor: playerColor(player.colorIndex),
              animationDelay: `${String(800 + index * 300)}ms`,
            }}
          >
            {player.name}: очки за слово
          </span>
        ))}
      </div>
    </div>
  );
}

/** Up to this many headlines fit one column in larger type. */
const ROOMY_HEADLINES = 3;

function Vote({ state }: { state: Extract<NewsScreenView, { phase: 'vote' }> }) {
  const voted = new Set(state.voted);
  const roomy = state.headlines.length <= ROOMY_HEADLINES;
  return (
    <div className="flex h-full flex-col px-[72px] pb-[56px]">
      <div className="flex min-h-[72px] items-center justify-between gap-12">
        <span className="font-display text-[56px] font-extrabold text-butter">
          Голосуйте за лучший заголовок
        </span>
        <Timer deadline={state.deadline} durationMs={state.durationMs} />
      </div>
      <ol
        className={`mt-8 grid min-h-0 flex-1 auto-rows-min gap-x-10 gap-y-8 ${roomy ? 'grid-cols-1' : 'grid-cols-2'}`}
      >
        {state.headlines.map((headline, index) => (
          <li
            key={headline.id}
            className="flex items-start gap-5 motion-safe:animate-pop"
            style={{ animationDelay: `${String(100 + index * 90)}ms` }}
          >
            <span className="flex size-[64px] shrink-0 items-center justify-center rounded-full bg-butter font-display text-[34px] font-bold text-ink">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <Clipping
                section={state.section}
                headline={headline}
                tilt={0}
                size={roomy ? 'medium' : 'small'}
              />
            </div>
          </li>
        ))}
      </ol>
      <PlayerChips players={state.players} done={voted} label="Проголосовали" />
    </div>
  );
}

function NameChip({ player, big = false }: { player: PlayerPublic | undefined; big?: boolean }) {
  if (!player) return null;
  return (
    <span
      className={`min-w-0 truncate rounded-full border-[3px] border-ink font-semibold text-ink ${big ? 'px-5 text-[34px]' : 'px-3 text-[26px]'}`}
      style={{ backgroundColor: playerColor(player.colorIndex) }}
    >
      {player.name}
    </span>
  );
}

/** Columns for the small headlines, by how many there are: no more than three rows of them. */
const REST_COLUMNS = [1, 1, 2, 3, 2, 3, 3, 3] as const;
/** The small headlines' share of the height against the main story's 3, by their rows. */
const REST_SHARE = [0, 1.4, 3, 6] as const;

/**
 * A round's outcome: the main story takes the screen, the rest stand small
 * below it without the lead-in they all share. Several main stories (a tie)
 * share the large place.
 */
function Result({ state }: { state: Extract<NewsScreenView, { phase: 'result' }> }) {
  const byId = new Map(state.players.map((player) => [player.id, player]));
  const main = state.headlines.filter((headline) => headline.mainStory);
  const rest = state.headlines.filter((headline) => !headline.mainStory);
  const restColumns = REST_COLUMNS[rest.length] ?? 3;
  const restRows = Math.ceil(rest.length / restColumns);
  return (
    <div className="flex h-full flex-col px-[72px] pb-[48px]">
      <div className="flex min-h-[72px] items-center justify-between">
        <RoundLabel round={state} />
        <span className="text-[30px] text-chalk/80">Слова подсвечены цветом их авторов</span>
      </div>
      {main.length > 0 && (
        <ol
          // Room above for the stamp that sticks out of the card.
          className={`mt-10 grid min-h-0 auto-rows-fr gap-x-10 gap-y-14 ${main.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}
          style={{ flex: `${String(main.length > 2 ? 5 : 3)} 1 0` }}
        >
          {main.map((headline) => (
            <li
              key={headline.id}
              className="relative flex min-h-0 flex-col gap-4 rounded-[32px] border-[8px] border-butter bg-chalk px-10 py-5 text-ink motion-safe:animate-pop"
            >
              <span
                className="absolute -top-[48px] right-8 rotate-3 rounded-[12px] border-[5px] border-ink bg-radish px-5 font-display text-[38px] font-extrabold text-ink motion-safe:animate-stamp"
                style={{ animationDelay: '1000ms' }}
              >
                ГЛАВНАЯ НОВОСТЬ
              </span>
              <FitText
                max={main.length > 1 ? 64 : 104}
                min={30}
                className="flex min-h-0 flex-1 items-center font-display leading-[1.15] font-extrabold"
              >
                <HeadlineText headline={headline} players={state.players} />
              </FitText>
              <Credit headline={headline} author={byId.get(headline.authorId)} big />
            </li>
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <ol
          className="mt-8 grid min-h-0 auto-rows-fr gap-x-8 gap-y-5"
          style={{
            flex: `${String(REST_SHARE[restRows] ?? 6)} 1 0`,
            gridTemplateColumns: `repeat(${String(restColumns)}, minmax(0, 1fr))`,
          }}
        >
          {rest.map((headline, index) => (
            <li
              key={headline.id}
              className="flex min-h-0 flex-col gap-2 rounded-[24px] border-[5px] border-ink bg-ink/35 px-6 py-3 motion-safe:animate-enter"
              // After the main story has had its moment.
              style={{ animationDelay: `${String(1500 + index * 120)}ms` }}
            >
              <FitText
                max={main.length > 0 ? 40 : 56}
                // Reached only when eight players all write as much as the headline allows.
                min={16}
                className="flex min-h-0 flex-1 items-center font-display leading-[1.15] font-extrabold"
              >
                <HeadlineText
                  headline={main.length > 0 ? { ...headline, leadIn: null } : headline}
                  players={state.players}
                />
              </FitText>
              <Credit headline={headline} author={byId.get(headline.authorId)} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Who made a headline and what it earned. */
function Credit({
  headline,
  author,
  big = false,
}: {
  headline: NewsResultHeadline;
  author: PlayerPublic | undefined;
  big?: boolean;
}) {
  return (
    <div className={`flex shrink-0 items-center gap-3 ${big ? 'text-[36px]' : 'text-[28px]'}`}>
      {big && <span className="text-ink/80">Автор:</span>}
      <NameChip player={author} big={big} />
      <span className="ml-auto shrink-0 font-display font-bold whitespace-nowrap tabular-nums">
        {headline.voterIds.length} {votesWord(headline.voterIds.length)}
        {headline.points > 0 && ` · +${String(headline.points)}`}
      </span>
    </div>
  );
}

/** Seconds left plus a bar that empties toward the deadline. */
function Timer({ deadline, durationMs }: { deadline: number; durationMs: number }) {
  const left = useCountdown(deadline);
  const seconds = Math.ceil(left / 1000);
  const urgent = seconds <= 5;
  return (
    <div className="flex items-center gap-6">
      <div className="h-[20px] w-[420px] overflow-hidden rounded-full bg-ink/50">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-linear ${
            urgent ? 'bg-radish' : 'bg-butter'
          }`}
          style={{ width: `${String((left / durationMs) * 100)}%` }}
        />
      </div>
      <span
        className={`min-w-[130px] text-right font-display text-[72px] leading-none font-extrabold tabular-nums ${
          urgent ? 'text-radish' : 'text-butter'
        }`}
      >
        {seconds}
      </span>
    </div>
  );
}

const VISIBLE_ROWS = 8;

function Standings({ title, standings }: { title: string; standings: NewsStanding[] }) {
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <Mascot className="absolute right-[48px] bottom-[32px] w-[330px]" />
      <h1 className="font-display text-[72px] leading-none font-extrabold text-butter">{title}</h1>
      <ol className="relative mt-10 flex max-w-[1400px] flex-col gap-4">
        {standings.slice(0, VISIBLE_ROWS).map((entry, index) => (
          <li
            key={entry.playerId}
            className={`flex h-[88px] items-center gap-8 rounded-[28px] bg-ink/35 px-8 motion-safe:animate-slide ${
              entry.left ? 'opacity-60' : ''
            }`}
            style={{ animationDelay: `${String(200 + index * 90)}ms` }}
          >
            <span className="w-[72px] font-display text-[44px] font-extrabold tabular-nums">
              {entry.rank}
            </span>
            <span
              className="size-[28px] shrink-0 rounded-full border-[3px] border-ink"
              style={{ backgroundColor: playerColor(entry.colorIndex) }}
            />
            <span className="flex min-w-0 flex-1 items-baseline gap-5">
              <span className="truncate font-display text-[40px] font-bold">{entry.name}</span>
              {entry.left && (
                <span className="shrink-0 text-[28px] text-chalk/70">не в комнате</span>
              )}
            </span>
            {entry.delta > 0 && (
              <span className="font-display text-[32px] font-bold text-correct tabular-nums">
                +{entry.delta}
              </span>
            )}
            <span className="w-[260px] text-right font-display text-[44px] font-extrabold tabular-nums">
              {entry.score}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** «Автор: … · Источники: …»; a narrow column names only the author. */
function Byline({
  story,
  byId,
  size = 'small',
  withSources = true,
}: {
  story: NewsStory;
  byId: Map<string, PlayerPublic>;
  size?: 'big' | 'small';
  withSources?: boolean;
}) {
  const sources = [
    ...new Set(
      story.words
        .map((word) => word.sourceId)
        .filter((id): id is string => id !== null && id !== story.authorId),
    ),
  ];
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.name ?? '…').join(', ');
  return (
    <p className={`text-ink/80 ${size === 'big' ? 'text-[30px]' : 'text-[26px]'}`}>
      Автор: <b>{byId.get(story.authorId)?.name ?? '…'}</b>
      {withSources && sources.length > 0 && <> · Источники: {names(sources)}</>}
    </p>
  );
}

/** Earlier rounds' main stories share the row below the top story: fewer of them, bigger type. */
const COLUMN_TYPE = [52, 44, 38] as const;
const MAX_COLUMNS = COLUMN_TYPE.length;

/**
 * Text that shrinks, from `max` down to `min` px, until it fits its box (which
 * the caller bounds), so a long headline is never cut off on the front page.
 */
function FitText({
  max,
  min,
  className,
  children,
}: {
  max: number;
  min: number;
  className: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const element = box.current;
    const content = text.current;
    if (!element || !content) return;
    let next = max;
    element.style.fontSize = `${String(next)}px`;
    // The lines' own height, not scrollHeight: Unbounded's tall glyphs poke out
    // of tight line boxes, and that alone is not overflow.
    const overflows = () => content.offsetHeight > element.clientHeight + 1;
    while (next > min && overflows()) {
      next -= 2;
      element.style.fontSize = `${String(next)}px`;
    }
    setSize(next);
  }, [max, min, children]);
  return (
    <div ref={box} className={`overflow-hidden ${className}`} style={{ fontSize: size }}>
      <div ref={text}>{children}</div>
    </div>
  );
}

const FRONT_PAGE_ROWS_WITH_MASCOT = 6;

/** The end of the game: the issue's front page next to the newsroom's standings. */
function FrontPage({ state }: { state: Extract<NewsScreenView, { phase: 'final' }> }) {
  const byId = new Map(state.players.map((player) => [player.id, player]));
  const [main, ...rest] = state.stories;
  const others = rest.slice(0, MAX_COLUMNS);
  const date = new Date().toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const titleOf = (id: string) =>
    [
      state.editorIds.includes(id) ? 'Главный редактор' : null,
      state.bestSourceIds.includes(id) ? 'Лучший источник' : null,
    ].filter((title) => title !== null);

  return (
    <div className="flex h-full gap-10 px-[72px] pb-[40px]">
      <article className="flex min-w-0 flex-1 -rotate-[0.4deg] flex-col overflow-hidden rounded-[6px] border-[6px] border-ink bg-chalk px-12 pt-6 pb-8 text-ink shadow-[0_14px_0_var(--color-ink)] motion-safe:animate-pop">
        <header className="flex flex-col items-center">
          <p className="text-[26px] text-ink/70 italic">Самая честная газета в мире</p>
          <h1 className="font-display text-[100px] leading-none font-extrabold tracking-tight">
            ПОТАТО НЬЮЗ
          </h1>
          <div
            className="mt-3 flex w-full justify-between border-y-[4px] border-ink py-1 text-[26px] font-semibold"
            data-testid="news-issue"
          >
            <span>
              {state.issue === null ? 'Свежий выпуск' : `Выпуск № ${String(state.issue)}`}
            </span>
            <span>{date}</span>
            <span>Цена: 1 картошка</span>
          </div>
        </header>
        {main ? (
          <section className="mt-5 border-b-[4px] border-ink pb-5">
            <p className="font-display text-[30px] font-bold text-radish-dark">{main.section}</p>
            <h2 className="mt-1">
              <FitText
                max={76}
                min={48}
                className="max-h-[250px] font-display leading-[1.05] font-extrabold"
              >
                <HeadlineText headline={main} />
              </FitText>
            </h2>
            <div className="mt-3">
              <Byline story={main} byId={byId} size="big" />
            </div>
          </section>
        ) : (
          <p className="mt-10 text-[40px]">Номер вышел без заголовков. Бывает и такое.</p>
        )}
        <div
          className="mt-5 grid min-h-0 flex-1 gap-8"
          style={{
            gridTemplateColumns: `repeat(${String(Math.max(others.length, 1))}, minmax(0, 1fr))`,
            // One row exactly as tall as the space left, so each column's headline fits into it.
            gridTemplateRows: 'minmax(0, 1fr)',
          }}
        >
          {others.map((story) => (
            <section
              key={story.id}
              className="flex min-h-0 flex-col gap-2 border-l-[3px] border-ink pl-6 first:border-l-0 first:pl-0"
            >
              <p className="font-display text-[26px] font-bold text-radish-dark">{story.section}</p>
              <h3 className="flex min-h-0 flex-1 flex-col">
                <FitText
                  max={COLUMN_TYPE[others.length - 1] ?? 38}
                  min={26}
                  className="min-h-0 flex-1 font-display leading-[1.1] font-extrabold"
                >
                  <HeadlineText headline={story} />
                </FitText>
              </h3>
              <Byline story={story} byId={byId} withSources={others.length < MAX_COLUMNS} />
            </section>
          ))}
        </div>
      </article>

      <aside className="relative flex w-[560px] shrink-0 flex-col">
        <h2 className="font-display text-[56px] font-extrabold text-butter">Редакция</h2>
        <ol className="mt-5 flex flex-col gap-3">
          {state.standings.slice(0, VISIBLE_ROWS).map((entry, index) => (
            <li
              key={entry.playerId}
              className={`flex flex-col rounded-[24px] px-6 py-3 motion-safe:animate-slide ${
                entry.rank === 1 ? 'border-[5px] border-ink bg-butter text-ink' : 'bg-ink/35'
              } ${entry.left ? 'opacity-60' : ''}`}
              style={{ animationDelay: `${String(300 + index * 90)}ms` }}
            >
              <div className="flex items-center gap-4">
                <span className="w-[48px] font-display text-[34px] font-extrabold tabular-nums">
                  {entry.rank}
                </span>
                <span
                  className="size-[24px] shrink-0 rounded-full border-[3px] border-ink"
                  style={{ backgroundColor: playerColor(entry.colorIndex) }}
                />
                <span className="min-w-0 flex-1 truncate font-display text-[32px] font-bold">
                  {entry.name}
                </span>
                <span className="font-display text-[34px] font-extrabold tabular-nums">
                  {entry.score}
                </span>
              </div>
              {titleOf(entry.playerId).length > 0 && (
                <span
                  className={`pl-[64px] text-[26px] ${entry.rank === 1 ? 'text-ink/80' : 'text-butter'}`}
                >
                  {titleOf(entry.playerId).join(' · ')}
                </span>
              )}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[28px] text-chalk/75">
          У лидера {state.standings[0]?.score ?? 0} {pointsWord(state.standings[0]?.score ?? 0)}
        </p>
        {/* Takes what the standings leave; a full newsroom leaves too little to stand in. */}
        {state.standings.length <= FRONT_PAGE_ROWS_WITH_MASCOT && (
          <div className="relative min-h-0 flex-1">
            <Mascot
              mood="cheer"
              className="absolute right-0 bottom-0 h-full max-h-[253px] w-[220px]"
            />
          </div>
        )}
      </aside>
    </div>
  );
}
