import {
  QUIZ_OPTION_COUNT,
  QuizScreenViewSchema,
  type PlayerPublic,
  type QuizScreenView,
  type QuizStanding,
} from '@freepotato/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { screenAudio } from '../../audio/engine.ts';
import { playSound } from '../../audio/sfx.ts';
import { useScreenAudio } from '../../audio/useScreenAudio.ts';
import { useCountdown } from '../../lib/clock.ts';
import { pointsWord } from '../../lib/plural.ts';
import { playerColor } from '../../ui/playerColors.ts';
import { Mascot } from '../../ui/Mascot.tsx';
import type { GameScreenProps } from '../registry.ts';
import { OPTION_LETTERS } from './letters.ts';
import { namesThatFit } from './pickers.ts';

/** Quiz on the shared screen. Laid out inside the 1920×1080 stage, below the room header. */
export default function QuizScreen({ view }: GameScreenProps) {
  const parsed = QuizScreenViewSchema.safeParse(view);
  if (!parsed.success) {
    return <p className="px-[72px] text-[40px] text-chalk/80">Игра загружается…</p>;
  }
  const state = parsed.data;
  // Each step enters with an animation; a question and its reveal are one step.
  const step = state.phase === 'reveal' ? 'question' : state.phase;
  const key = 'index' in state ? `${step}-${String(state.index)}` : step;
  return (
    <div key={key} className="h-full motion-safe:animate-enter">
      <QuizSounds state={state} />
      <Phase state={state} />
    </div>
  );
}

/** The quiz's own sounds. Mounted once per step, so mounting starts the step's sound. */
function QuizSounds({ state }: { state: QuizScreenView }) {
  const { phase } = state;
  const question = state.phase === 'question' ? state : null;
  const answered = question?.answered.length ?? 0;
  const seconds = Math.ceil(useCountdown(question?.deadline ?? null) / 1000);
  const hasAudio = question?.audio != null;
  const answeredBefore = useRef(answered);

  useEffect(() => {
    if (phase === 'question' && !hasAudio) playSound('question');
    else if (phase === 'reveal') playSound('reveal');
    else if (phase === 'leaderboard') playSound('standings');
    else if (phase === 'final') playSound('fanfare');
    // The question's own sound plays instead of the chime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (answered > answeredBefore.current) playSound('answer');
    answeredBefore.current = answered;
  }, [answered]);

  useEffect(() => {
    if (phase === 'question' && seconds >= 1 && seconds <= 5) playSound('tick');
  }, [phase, seconds]);

  return null;
}

function Phase({ state }: { state: QuizScreenView }) {
  switch (state.phase) {
    case 'intro':
      return <Intro total={state.total} deadline={state.deadline} />;
    case 'question':
    case 'reveal':
      return <Question state={state} />;
    case 'leaderboard':
      return (
        <Standings
          title={`Вопрос ${state.index + 1} из ${state.total}`}
          standings={state.standings}
          showDelta
        />
      );
    case 'final':
      return <Final standings={state.standings} />;
  }
}

function Intro({ total, deadline }: { total: number; deadline: number }) {
  const seconds = Math.ceil(useCountdown(deadline) / 1000);
  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden px-[72px] pb-[200px]">
      <Mascot className="absolute right-[140px] bottom-[48px] w-[400px]" />
      <h1 className="font-display text-[150px] leading-none font-extrabold text-butter">
        Приготовьтесь!
      </h1>
      <p className="mt-10 text-[48px]">
        Вопросов: {total}. Начинаем через{' '}
        <span className="font-display font-bold tabular-nums">{Math.max(seconds, 1)}</span>
      </p>
    </div>
  );
}

type QuestionState = Extract<QuizScreenView, { phase: 'question' | 'reveal' }>;

function Question({ state }: { state: QuestionState }) {
  const reveal = state.phase === 'reveal';
  const answered = state.phase === 'question' ? new Set(state.answered) : new Set<string>();
  const byId = new Map(state.players.map((player) => [player.id, player]));
  const pickersOf = (index: number) =>
    state.phase === 'reveal'
      ? (state.picks[index] ?? [])
          .map((id) => byId.get(id))
          .filter((player) => player !== undefined)
      : [];

  return (
    <div className="flex h-full flex-col px-[72px] pb-[56px]">
      {/* As tall as the timer, so swapping it for the verdict moves nothing below. */}
      <div className="flex min-h-[72px] items-center justify-between gap-12">
        <div className="flex items-center gap-8">
          {/* Small enough to sit in the row without making it taller; cheers at each reveal. */}
          <Mascot
            moves="calm"
            className="-my-[30px] h-[116px] w-[101px] shrink-0"
            reaction={reveal ? { type: 'cheer', id: state.index } : null}
          />
          <span className="text-[32px] text-chalk/75">
            Вопрос {state.index + 1} из {state.total}
          </span>
          {state.audio && <QuestionAudio key={state.index} src={state.audio} />}
        </div>
        {state.phase === 'question' ? (
          <Timer deadline={state.deadline} durationMs={state.durationMs} />
        ) : (
          <span className="font-display text-[36px] font-bold text-correct">Правильный ответ</span>
        )}
      </div>

      {state.image ? (
        <>
          <h1
            className={`mt-5 line-clamp-2 shrink-0 font-display leading-[1.12] font-bold text-chalk ${
              state.text.length > LONG_QUESTION ? 'text-[40px]' : 'text-[48px]'
            }`}
          >
            {state.text}
          </h1>
          {/* The picture is often the question itself, so it takes all it can; answers stand beside it. */}
          <div className="mt-6 flex min-h-0 flex-1 gap-9">
            <Picture key={state.image} src={state.image} />
            <ol className="flex min-w-0 flex-1 flex-col gap-6">
              {state.options.map((option, index) => (
                <Option
                  key={index}
                  index={index}
                  text={option}
                  correct={reveal ? index === state.correctIndex : null}
                  pickers={pickersOf(index)}
                  beside
                />
              ))}
            </ol>
          </div>
        </>
      ) : (
        <>
          <div className="mt-6 flex min-h-0 flex-1">
            <h1 className="line-clamp-3 min-w-0 flex-1 font-display text-[60px] leading-[1.12] font-bold text-chalk">
              {state.text}
            </h1>
          </div>
          <ol className="mt-8 grid grid-cols-2 gap-7">
            {state.options.map((option, index) => (
              <Option
                key={index}
                index={index}
                text={option}
                correct={reveal ? index === state.correctIndex : null}
                pickers={pickersOf(index)}
              />
            ))}
          </ol>
        </>
      )}

      {/* Hidden, not removed, at the reveal: the picture and options keep their places. */}
      <div
        className={`flex items-center gap-6 ${state.image ? 'mt-6' : 'mt-8'} ${reveal ? 'invisible' : ''}`}
        aria-hidden={reveal}
      >
        <span className="shrink-0 text-[30px] text-chalk/85">
          Ответили {answered.size} из {state.players.length}
        </span>
        <ul className="flex flex-wrap gap-2">
          {state.players.map((player) => (
            <li
              key={player.id}
              className={`rounded-full border-4 py-1 font-semibold ${
                // A full room stays on one line, leaving the height to the picture.
                state.players.length > 8 ? 'px-3 text-[24px]' : 'px-5 text-[28px]'
              } ${
                answered.has(player.id)
                  ? 'border-ink text-ink motion-safe:animate-pop'
                  : 'border-chalk/40 text-chalk/80'
              }`}
              style={
                answered.has(player.id)
                  ? { backgroundColor: playerColor(player.colorIndex) }
                  : undefined
              }
            >
              {player.name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The picture is laid out for this shape until its own is known; generated ones are close to it. */
const USUAL_RATIO = 16 / 9;
/** Leaves the answers a column wide enough for their usual length. */
const PICTURE_MAX_WIDTH = 1130;
/** Beside a picture, a question longer than this drops a size to stay on two lines. */
const LONG_QUESTION = 75;

/** The question's picture, as large as its shape allows; a narrow one leaves more to the answers. */
function Picture({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(USUAL_RATIO);
  const [height, setHeight] = useState(0);

  // The height left over depends on the question's lines and the players' row.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    // Layout size, not the screen one: ScaledStage's transform does not affect it.
    const measure = () => setHeight(element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = Math.round(Math.min(PICTURE_MAX_WIDTH, height * ratio));
  return (
    <div ref={box} className="flex shrink-0 items-center" style={{ width }}>
      <img
        src={src}
        alt="Иллюстрация к вопросу"
        onLoad={({ currentTarget: image }) => {
          if (image.naturalHeight > 0) setRatio(image.naturalWidth / image.naturalHeight);
        }}
        className="rounded-[32px] border-[6px] border-ink bg-ink/40 object-cover"
        style={{ width, height: Math.round(width / ratio) }}
      />
    </div>
  );
}

/** Beside a picture, longer answers drop a size to stay on two lines. */
function besideTextSize(length: number): string {
  if (length > 38) return 'text-[30px]';
  return length > 30 ? 'text-[34px]' : 'text-[40px]';
}

function Option({
  index,
  text,
  correct,
  pickers,
  beside = false,
}: {
  index: number;
  text: string;
  /** Null until the reveal. */
  correct: boolean | null;
  pickers: PlayerPublic[];
  /** In the narrow column next to a picture, not in the wide two-column grid. */
  beside?: boolean;
}) {
  const wrong = correct === false;
  return (
    <li
      className={`relative motion-safe:animate-pop ${beside ? 'min-h-0 flex-1' : ''}`}
      // Options pop in one after another; the correct one bounces at the reveal.
      // Each lies over the next one, so the names on its lower edge stay whole.
      style={{
        animationDelay: `${String(150 + index * 90)}ms`,
        zIndex: QUIZ_OPTION_COUNT - index,
      }}
    >
      <div
        className={`flex h-full items-center rounded-[32px] border-[6px] border-ink text-ink transition-opacity duration-300 ${
          beside ? 'gap-5 px-6 py-2' : 'min-h-[150px] gap-6 px-8 py-5'
        } ${correct ? 'bg-correct motion-safe:animate-cheer' : 'bg-chalk'} ${wrong ? 'opacity-40' : ''}`}
      >
        <span className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-ink font-display text-[36px] font-bold text-chalk">
          {OPTION_LETTERS[index]}
        </span>
        <span
          className={`min-w-0 flex-1 leading-[1.15] font-semibold wrap-break-word ${
            beside ? besideTextSize(text.length) : 'text-[40px]'
          }`}
        >
          {text}
        </span>
      </div>
      {pickers.length > 0 && (
        <PickerRow players={pickers} widthPx={beside ? BESIDE_ROW_PX : GRID_ROW_PX} />
      )}
    </li>
  );
}

/** Width of the names' row on an answer: in the column beside a picture and in the grid. */
const BESIDE_ROW_PX = 570;
const GRID_ROW_PX = 780;

/**
 * Who picked an answer, as stickers half over its lower edge: they take no room
 * from the text, and the answers keep their places at the reveal.
 */
function PickerRow({ players, widthPx }: { players: PlayerPublic[]; widthPx: number }) {
  // Shorter names first: more of them fit.
  const ordered = [...players].sort((a, b) => a.name.length - b.name.length);
  const fit = namesThatFit(
    ordered.map((player) => player.name),
    widthPx,
  );
  const chip = 'rounded-full border-[4px] border-ink px-4 text-[26px] leading-[36px] font-semibold';
  return (
    <ul className="absolute right-5 -bottom-[22px] flex gap-2 whitespace-nowrap text-ink motion-safe:animate-pop">
      {ordered.slice(0, fit).map((player) => (
        <li
          key={player.id}
          className={chip}
          style={{ backgroundColor: playerColor(player.colorIndex) }}
        >
          {player.name}
        </li>
      ))}
      {fit < players.length && (
        <li className={`${chip} bg-ink text-chalk`}>+{players.length - fit}</li>
      )}
    </ul>
  );
}

/**
 * Plays the question's sound once it appears, through the screen's effects bus;
 * the background music fades out while it plays. Browsers may block autoplay on
 * a screen nobody has clicked yet; then a button starts it.
 */
function QuestionAudio({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const releaseDuck = useRef<(() => void) | null>(null);
  const [refused, setRefused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const engineBlocked = useScreenAudio().blocked;
  const blocked = refused || engineBlocked;

  const duck = (on: boolean) => {
    if (on && !releaseDuck.current) releaseDuck.current = screenAudio.holdDuck();
    if (!on) {
      releaseDuck.current?.();
      releaseDuck.current = null;
    }
  };

  const play = (element: HTMLAudioElement) => {
    screenAudio.unlock();
    element.currentTime = 0;
    element.play().then(
      () => setRefused(false),
      () => setRefused(true),
    );
  };

  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    screenAudio.connectEffect(element);
    element.currentTime = 0;
    element.play().then(
      () => setRefused(false),
      () => setRefused(true),
    );
    return () => {
      element.pause();
      releaseDuck.current?.();
      releaseDuck.current = null;
    };
  }, [src]);

  // Sound was unlocked elsewhere (a click on the page): retry a refused start.
  useEffect(() => {
    if (!engineBlocked && refused && audio.current) play(audio.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineBlocked]);

  return (
    <>
      <audio
        ref={audio}
        src={src}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          duck(true);
        }}
        onPause={() => {
          setPlaying(false);
          duck(false);
        }}
        onEnded={() => {
          setPlaying(false);
          duck(false);
        }}
      />
      <button
        type="button"
        onClick={() => audio.current && play(audio.current)}
        className={`flex items-center gap-4 rounded-full border-[5px] border-ink px-7 py-2 font-display text-[28px] font-bold outline-none focus-visible:ring-[8px] focus-visible:ring-radish ${
          blocked ? 'bg-butter text-ink motion-safe:animate-pulse' : 'bg-chalk/15 text-chalk'
        }`}
      >
        <span aria-hidden="true">{blocked ? '▶' : playing ? '♪' : '↻'}</span>
        {blocked ? 'Включить звук' : playing ? 'Звучит' : 'Ещё раз'}
      </button>
    </>
  );
}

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
          style={{ width: `${(left / durationMs) * 100}%` }}
        />
      </div>
      <span
        className={`min-w-[110px] text-right font-display text-[72px] leading-none font-extrabold tabular-nums ${
          urgent ? 'text-radish' : 'text-butter'
        }`}
      >
        {seconds}
      </span>
    </div>
  );
}

/** A full room fits: past seven players the rows shrink to share this height (px). */
const VISIBLE_ROWS = 12;
const ROOMY_ROWS = 7;
const TABLE_HEIGHT = 700;
const DENSE_GAP = 8;

function Standings({
  title,
  standings,
  showDelta,
}: {
  title: string;
  standings: QuizStanding[];
  showDelta: boolean;
}) {
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <Mascot className="absolute right-[48px] bottom-[32px] w-[330px]" />
      <h1 className="font-display text-[72px] leading-none font-extrabold text-butter">{title}</h1>
      <StandingsTable standings={standings.slice(0, VISIBLE_ROWS)} showDelta={showDelta} />
    </div>
  );
}

function StandingsTable({
  standings,
  showDelta,
  highlightWinner = false,
}: {
  standings: QuizStanding[];
  showDelta: boolean;
  highlightWinner?: boolean;
}) {
  const count = standings.length;
  const roomy = count <= ROOMY_ROWS;
  const height = roomy ? 88 : Math.floor((TABLE_HEIGHT - (count - 1) * DENSE_GAP) / count);
  const small = height < 70;
  const numberSize = small ? 'text-[34px]' : 'text-[44px]';
  return (
    <ol
      className="relative mt-10 flex max-w-[1400px] flex-col"
      style={{ gap: roomy ? 16 : DENSE_GAP }}
    >
      {standings.map((entry, index) => {
        const winner = highlightWinner && entry.rank === 1;
        return (
          <li
            key={entry.playerId}
            className={`flex shrink-0 items-center gap-8 ${small ? 'rounded-[20px]' : 'rounded-[28px]'} px-8 leading-none motion-safe:animate-slide ${
              winner ? 'border-[6px] border-ink bg-butter text-ink' : 'bg-ink/35'
            } ${entry.left ? 'opacity-60' : ''}`}
            // Rows arrive top to bottom, after the title.
            style={{ height, animationDelay: `${String(200 + index * 90)}ms` }}
          >
            <span className={`w-[72px] font-display ${numberSize} font-extrabold tabular-nums`}>
              {entry.rank}
            </span>
            <span
              className="size-[28px] shrink-0 rounded-full border-[3px] border-ink"
              style={{ backgroundColor: playerColor(entry.colorIndex) }}
            />
            <span className="flex min-w-0 flex-1 items-baseline gap-5">
              <span
                className={`truncate font-display leading-tight font-bold ${small ? 'text-[32px]' : 'text-[40px]'}`}
              >
                {entry.name}
              </span>
              {entry.left && (
                <span
                  className={`shrink-0 text-[28px] ${winner ? 'text-ink/80' : 'text-chalk/70'}`}
                >
                  не в комнате
                </span>
              )}
            </span>
            {showDelta && entry.delta > 0 && (
              <span className="font-display text-[32px] font-bold text-correct tabular-nums">
                +{entry.delta}
              </span>
            )}
            {!showDelta && (
              <span className={`text-[28px] ${winner ? 'text-ink/80' : 'text-chalk/70'}`}>
                верных: {entry.correct}
              </span>
            )}
            <span
              className={`w-[260px] text-right font-display ${numberSize} font-extrabold tabular-nums`}
            >
              {entry.score}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Final({ standings }: { standings: QuizStanding[] }) {
  const winners = standings.filter((entry) => entry.rank === 1);
  const headline =
    winners.length === 1
      ? `Победа: ${winners[0]?.name ?? ''}!`
      : winners.length > 1
        ? `Ничья: ${winners.map((entry) => entry.name).join(', ')}`
        : 'Итоги';
  const best = winners[0]?.score ?? 0;
  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <Mascot mood="cheer" className="absolute right-[48px] bottom-[32px] w-[330px]" />
      <h1 className="font-display text-[88px] leading-none font-extrabold text-butter">
        {headline}
      </h1>
      <p className="mt-4 text-[32px] text-chalk/80">
        {best} {pointsWord(best)} у лидера
      </p>
      <StandingsTable
        standings={standings.slice(0, VISIBLE_ROWS)}
        showDelta={false}
        highlightWinner
      />
    </div>
  );
}
