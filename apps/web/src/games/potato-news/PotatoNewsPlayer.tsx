import { useEffect, useRef, useState } from 'react';
import {
  NEWS_ANSWER_MAX_LENGTH,
  NewsPlayerViewSchema,
  type NewsPlayerView,
} from '@freepotato/protocol';
import { useCountdown } from '../../lib/clock.ts';
import { plural, pointsWord } from '../../lib/plural.ts';
import { vibrate } from '../../lib/vibrate.ts';
import { ActionBar } from '../../ui/ActionBar.tsx';
import { primaryButton, secondaryButton } from '../../ui/buttons.ts';
import type { GamePlayerProps } from '../registry.ts';
import { Composer, tileWords } from './Composer.tsx';
import { HeadlineText } from './HeadlineText.tsx';

/** The phone buzzes once when this much of the layout time is left. */
const HURRY_MS = 10_000;

type Send = (payload: unknown) => void;

/** Potato News on a player's phone. */
export default function PotatoNewsPlayer({ view, sendInput }: GamePlayerProps) {
  const parsed = NewsPlayerViewSchema.safeParse(view);
  if (!parsed.success) return <p className="text-center text-chalk/80">Игра загружается…</p>;
  const state = parsed.data;
  // Keyed by phase and round: each step enters with an animation and starts with fresh local state.
  const key =
    state.phase === 'tutorial'
      ? `tutorial-${state.step}`
      : 'round' in state
        ? `${state.phase}-${String(state.round)}`
        : state.phase;
  return (
    <div key={key} className="motion-safe:animate-enter">
      <Phase state={state} sendInput={sendInput} />
    </div>
  );
}

function Phase({ state, sendInput }: { state: NewsPlayerView; sendInput: Send }) {
  switch (state.phase) {
    case 'tutorial':
      return <Tutorial state={state} sendInput={sendInput} />;
    case 'intro':
      return (
        <Message
          title="Вы — корреспондент"
          text={`«Потато ньюз» выходит в ${String(state.rounds)} ${plural(state.rounds, ['раунд', 'раунда', 'раундов'])}. Смотрите на экран.`}
        />
      );
    case 'interview':
      return <Interview state={state} sendInput={sendInput} />;
    case 'layout':
      return <Layout state={state} sendInput={sendInput} />;
    case 'watch':
      return (
        <div className="flex flex-col gap-5">
          <Message title="Смотрите на экран" text="" />
          {state.headline && <OwnHeadline headline={state.headline} />}
        </div>
      );
    case 'vote':
      return <Vote state={state} sendInput={sendInput} />;
    case 'result':
      return <Result state={state} />;
    case 'final':
      return <Final state={state} />;
  }
}

/** A rule being told on the screen; the captain may move on or skip the rest. */
function Tutorial({
  state,
  sendInput,
}: {
  state: Extract<NewsPlayerView, { phase: 'tutorial' }>;
  sendInput: Send;
}) {
  const [sent, setSent] = useState(false);
  const send = (action: 'next' | 'skip') => {
    setSent(true);
    sendInput({ type: 'tutorial', action });
  };
  return (
    <div className="flex flex-col gap-5 py-4">
      <p className="text-center text-sm font-semibold tracking-wide text-chalk/60 uppercase">
        Слушаем правила
      </p>
      <h2 className="text-center font-display text-3xl font-extrabold text-butter motion-safe:animate-pop">
        {state.title}
      </h2>
      <div className="flex flex-col gap-2 text-center text-lg text-chalk/90">
        {state.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {state.captain && (
        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={sent}
            onClick={() => send('next')}
          >
            Дальше
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={sent}
            onClick={() => send('skip')}
          >
            Пропустить обучение
          </button>
        </div>
      )}
    </div>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-3 py-6 text-center">
      <h2 className="font-display text-3xl font-extrabold text-butter motion-safe:animate-pop">
        {title}
      </h2>
      {text && <p className="text-lg text-chalk/85">{text}</p>}
    </div>
  );
}

function OwnHeadline({ headline }: { headline: Parameters<typeof HeadlineText>[0]['headline'] }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-chalk/75">Ваш заголовок</span>
      <p className="rounded-xl border-4 border-ink bg-chalk p-4 font-display text-lg leading-snug font-bold text-ink">
        <HeadlineText headline={headline} />
      </p>
    </div>
  );
}

function Countdown({ deadline }: { deadline: number }) {
  const left = useCountdown(deadline);
  return (
    <span
      className={`font-display text-xl font-bold tabular-nums ${left <= 5000 ? 'text-radish' : 'text-butter'}`}
    >
      {Math.ceil(left / 1000)} с
    </span>
  );
}

function RoundBar({
  state,
  label,
}: {
  state: { round: number; rounds: number; deadline: number };
  label: string;
}) {
  const final = state.round === state.rounds - 1;
  return (
    <div className="flex items-center justify-between text-chalk/80">
      <span>
        {final ? 'Финал' : `Раунд ${String(state.round + 1)} из ${String(state.rounds)}`} · {label}
      </span>
      <Countdown deadline={state.deadline} />
    </div>
  );
}

function Interview({
  state,
  sendInput,
}: {
  state: Extract<NewsPlayerView, { phase: 'interview' }>;
  sendInput: Send;
}) {
  const current = state.answers.indexOf(null);
  const canPlay = state.canPlay;
  useEffect(() => {
    if (canPlay) vibrate('nudge');
  }, [canPlay]);

  if (!state.canPlay) {
    return (
      <Message
        title="Вы в редакции!"
        text="Этот раунд уже идёт. Вы играете со следующего, а пока смотрите на экран."
      />
    );
  }
  if (current === -1) {
    return <Message title="Интервью окончено" text="Ждём остальных." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <RoundBar state={state} label="Интервью" />
      <QuestionForm
        key={current}
        round={state.round}
        index={current}
        total={state.questions.length}
        question={state.questions[current] ?? ''}
        draft={state.draft}
        deadline={state.deadline}
        sendInput={sendInput}
      />
    </div>
  );
}

function QuestionForm({
  round,
  index,
  total,
  question,
  draft,
  deadline,
  sendInput,
}: {
  round: number;
  index: number;
  total: number;
  question: string;
  draft: string;
  deadline: number;
  sendInput: Send;
}) {
  const [text, setText] = useState(draft);
  const typed = useRef(false);
  const timeUp = useCountdown(deadline) === 0;

  // The server keeps what is typed: it survives a reconnect and is sent when time runs out.
  useEffect(() => {
    if (!typed.current) return;
    const timer = setTimeout(
      () => sendInput({ type: 'answer-draft', round, questionIndex: index, text }),
      400,
    );
    return () => clearTimeout(timer);
  }, [text, round, index, sendInput]);

  const send = () => {
    if (text.trim() === '' || timeUp) return;
    vibrate('tap');
    sendInput({ type: 'answer', round, questionIndex: index, text: text.trim() });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <span className="text-sm text-chalk/75">
        Вопрос {index + 1} из {total}
      </span>
      <label htmlFor="news-answer" className="font-display text-xl leading-snug font-bold">
        {question}
      </label>
      <textarea
        id="news-answer"
        value={text}
        maxLength={NEWS_ANSWER_MAX_LENGTH}
        rows={3}
        disabled={timeUp}
        onChange={(event) => {
          typed.current = true;
          setText(event.target.value);
        }}
        className="w-full resize-none rounded-2xl border-4 border-ink bg-chalk p-3 text-lg text-ink outline-none focus-visible:ring-4 focus-visible:ring-radish"
      />
      <div className="flex justify-end text-sm text-chalk/70">
        {text.length} / {NEWS_ANSWER_MAX_LENGTH}
      </div>
      <button type="submit" className={primaryButton} disabled={text.trim() === '' || timeUp}>
        {timeUp ? 'Время вышло' : 'Ответить'}
      </button>
    </form>
  );
}

function Layout({
  state,
  sendInput,
}: {
  state: Extract<NewsPlayerView, { phase: 'layout' }>;
  sendInput: Send;
}) {
  const left = useCountdown(state.deadline);
  const timeUp = left === 0;
  const { canPlay, submitted } = state;
  const hurry = canPlay && !submitted && left > 0 && left <= HURRY_MS;
  useEffect(() => {
    if (canPlay) vibrate('nudge');
  }, [canPlay]);
  useEffect(() => {
    if (hurry) vibrate('nudge');
  }, [hurry]);

  if (!canPlay) {
    return (
      <Message
        title="Вёрстка"
        text="В этом раунде у вас нет слов: вы пришли после интервью. Играете со следующего."
      />
    );
  }
  const headline = { id: 'draft', leadIn: state.leadIn, words: tileWords(state.tiles, state.hand) };
  if (submitted) {
    return (
      <div className="flex flex-col gap-5">
        <Message title="В печати!" text="Ждём остальных." />
        <OwnHeadline headline={headline} />
      </div>
    );
  }
  if (timeUp) {
    return (
      <div className="flex flex-col gap-5">
        <Message
          title="Время вышло"
          text={
            state.tiles.length > 0
              ? 'Если заголовок был готов, он уйдёт в печать сам.'
              : 'В этот раз без заголовка.'
          }
        />
        {state.tiles.length > 0 && <OwnHeadline headline={headline} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <RoundBar state={state} label="Вёрстка" />
      <div className="flex items-center gap-2">
        <span className="rounded-lg border-[3px] border-ink bg-radish px-2 font-display text-sm font-extrabold text-ink">
          {state.section}
        </span>
        {state.final && <span className="text-sm text-butter">очки ×2</span>}
      </div>
      <Composer
        hand={state.hand}
        leadIn={state.leadIn}
        initialTiles={state.tiles}
        locked={timeUp}
        onChange={(tiles) => sendInput({ type: 'draft', round: state.round, tiles })}
        onSubmit={(tiles) => sendInput({ type: 'submit', round: state.round, tiles })}
      />
    </div>
  );
}

function Vote({
  state,
  sendInput,
}: {
  state: Extract<NewsPlayerView, { phase: 'vote' }>;
  sendInput: Send;
}) {
  const [selected, setSelected] = useState<string | null>(state.votedId);
  const timeUp = useCountdown(state.deadline) === 0;
  const voted = state.votedId !== null;
  const locked = voted || timeUp || !state.canVote;
  const canVote = state.canVote;
  useEffect(() => {
    if (canVote) vibrate('nudge');
  }, [canVote]);

  if (!state.canVote) {
    return <Message title="Голосование" text="В этот раз голосуют другие. Смотрите на экран." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <RoundBar state={state} label="Голосование" />
      <h2 className="font-display text-xl font-bold">Какой заголовок лучший?</h2>
      <ul className="flex flex-col gap-3" role="radiogroup" aria-label="Заголовки">
        {state.options.map((option) => {
          const chosen = (state.votedId ?? selected) === option.id;
          return (
            <li key={option.id}>
              <button
                type="button"
                role="radio"
                aria-checked={chosen}
                disabled={locked}
                onClick={() => setSelected(option.id)}
                className={`flex w-full items-start gap-3 rounded-2xl border-4 border-ink px-4 py-3 text-left text-ink outline-none focus-visible:ring-4 focus-visible:ring-radish ${
                  chosen ? 'bg-butter' : 'bg-chalk'
                } ${locked && !chosen ? 'opacity-50' : ''}`}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink font-display text-sm font-bold text-chalk">
                  {option.number}
                </span>
                <span className="font-display text-base leading-snug font-bold">
                  <HeadlineText headline={option} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {voted ? (
        <p className="text-center text-lg text-chalk/85">Голос принят. Ждём остальных.</p>
      ) : timeUp ? (
        <p className="text-center text-lg text-chalk/85">Время вышло.</p>
      ) : (
        <ActionBar>
          <button
            type="button"
            className={primaryButton}
            disabled={selected === null}
            onClick={() => {
              if (selected === null) return;
              vibrate('tap');
              sendInput({ type: 'vote', round: state.round, headlineId: selected });
            }}
          >
            Отдать голос
          </button>
        </ActionBar>
      )}
    </div>
  );
}

function Result({ state }: { state: Extract<NewsPlayerView, { phase: 'result' }> }) {
  const gained = state.authorPoints + state.sourcePoints;
  useEffect(() => {
    if (gained > 0) vibrate('right');
  }, [gained]);
  return (
    <div className="flex flex-col gap-4 text-center">
      <h2 className="font-display text-4xl font-extrabold text-butter motion-safe:animate-cheer">
        {gained > 0 ? `+${String(gained)} ${pointsWord(gained)}` : 'Без очков'}
      </h2>
      {state.mainStory && (
        <p className="mx-auto rotate-2 rounded-lg border-4 border-ink bg-radish px-3 font-display font-extrabold text-ink">
          ГЛАВНАЯ НОВОСТЬ
        </p>
      )}
      {state.headline ? (
        <div className="text-left">
          <OwnHeadline headline={state.headline} />
          <p className="mt-2 text-chalk/85">
            {state.votes} {plural(state.votes, ['голос', 'голоса', 'голосов'])} · +
            {state.authorPoints} как автору
          </p>
        </div>
      ) : (
        <p className="text-chalk/85">В этом раунде без заголовка.</p>
      )}
      <p className="text-chalk/85">
        {state.sourcePoints > 0
          ? `+${String(state.sourcePoints)} — ваши слова были в чужих заголовках`
          : 'Ваши слова в этот раз не набрали голосов.'}
      </p>
      <p className="text-lg text-chalk/85">
        Всего: {state.score} {pointsWord(state.score)}
      </p>
    </div>
  );
}

function Final({ state }: { state: Extract<NewsPlayerView, { phase: 'final' }> }) {
  const won = state.rank === 1;
  useEffect(() => {
    if (won) vibrate('win');
  }, [won]);
  const titles = [
    state.editor ? 'Главный редактор' : null,
    state.bestSource ? 'Лучший источник' : null,
  ].filter((title) => title !== null);
  return (
    <div className="flex flex-col gap-3 py-6 text-center">
      <h2 className="font-display text-4xl font-extrabold text-butter motion-safe:animate-pop">
        {won ? 'Вы победили!' : `${String(state.rank)}-е место`}
      </h2>
      {!won && <p className="-mt-2 text-lg text-chalk/85">из {state.playerCount} игроков</p>}
      <p className="font-display text-2xl font-bold">
        {state.score} {pointsWord(state.score)}
      </p>
      {titles.length > 0 && (
        <p className="font-display text-xl text-radish">{titles.join(' · ')}</p>
      )}
    </div>
  );
}
