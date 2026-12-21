import { useEffect, useRef, useState } from 'react';
import {
  NEWS_ANSWER_MAX_LENGTH,
  NEWS_GLUE_WORDS,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_HEADLINE_MAX_TILES,
  NEWS_HEADLINE_MIN_TILES,
  NEWS_PUNCTUATION,
  NewsPlayerViewSchema,
  headlineText,
  type NewsHandWord,
  type NewsPlayerView,
  type NewsTile,
} from '@freepotato/protocol';
import { useCountdown } from '../../lib/clock.ts';
import { plural, pointsWord } from '../../lib/plural.ts';
import { vibrate } from '../../lib/vibrate.ts';
import { primaryButton } from '../../ui/buttons.ts';
import type { GamePlayerProps } from '../registry.ts';
import { HeadlineText } from './HeadlineText.tsx';

type Send = (payload: unknown) => void;

/** Potato News on a player's phone. */
export default function PotatoNewsPlayer({ view, sendInput }: GamePlayerProps) {
  const parsed = NewsPlayerViewSchema.safeParse(view);
  if (!parsed.success) return <p className="text-center text-chalk/80">Игра загружается…</p>;
  const state = parsed.data;
  // Keyed by phase and round: each step enters with an animation and starts with fresh local state.
  const key = 'round' in state ? `${state.phase}-${String(state.round)}` : state.phase;
  return (
    <div key={key} className="motion-safe:animate-enter">
      <Phase state={state} sendInput={sendInput} />
    </div>
  );
}

function Phase({ state, sendInput }: { state: NewsPlayerView; sendInput: Send }) {
  switch (state.phase) {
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

const tileBase =
  'rounded-xl border-[3px] border-ink px-3 py-1.5 text-lg font-semibold outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-35';

function Layout({
  state,
  sendInput,
}: {
  state: Extract<NewsPlayerView, { phase: 'layout' }>;
  sendInput: Send;
}) {
  const [tiles, setTiles] = useState<NewsTile[]>(state.tiles);
  const timeUp = useCountdown(state.deadline) === 0;
  const canPlay = state.canPlay;
  useEffect(() => {
    if (canPlay) vibrate('nudge');
  }, [canPlay]);

  if (!state.canPlay) {
    return (
      <Message
        title="Вёрстка"
        text="В этом раунде у вас нет слов: вы пришли после интервью. Играете со следующего."
      />
    );
  }

  const handById = new Map(state.hand.map((word) => [word.id, word]));
  const words = tiles.map((tile) => ({
    text: tile.kind === 'hand' ? (handById.get(tile.wordId)?.text ?? '') : tile.text,
    punct: tile.kind === 'punct',
    sourceId: null,
  }));
  const headline = { id: 'draft', leadIn: state.leadIn, words };
  const length = headlineText({ leadIn: null, words }).length;
  const used = new Set(tiles.flatMap((tile) => (tile.kind === 'hand' ? [tile.wordId] : [])));
  const full = tiles.length >= NEWS_HEADLINE_MAX_TILES;
  const printable =
    tiles.length >= NEWS_HEADLINE_MIN_TILES &&
    tiles.some((tile) => tile.kind === 'hand') &&
    length <= NEWS_HEADLINE_MAX_LENGTH;
  const locked = state.submitted || timeUp;

  const update = (next: NewsTile[]) => {
    setTiles(next);
    sendInput({ type: 'draft', round: state.round, tiles: next });
  };
  const add = (tile: NewsTile) => {
    if (!locked && !full) update([...tiles, tile]);
  };
  const remove = (index: number) => {
    if (!locked) update(tiles.filter((_, other) => other !== index));
  };
  const submit = () => {
    if (!printable || locked) return;
    vibrate('tap');
    sendInput({ type: 'submit', round: state.round, tiles });
  };

  if (state.submitted) {
    return (
      <div className="flex flex-col gap-5">
        <Message title="В печати!" text="Ждём остальных." />
        <OwnHeadline headline={headline} />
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

      <div
        aria-label="Заголовок"
        className="flex min-h-[120px] flex-wrap content-start items-center gap-1.5 rounded-xl border-4 border-ink bg-chalk p-3 text-ink"
      >
        {state.leadIn && (
          <span className="mr-1 font-display text-base font-bold text-ink/60 uppercase">
            {state.leadIn}
          </span>
        )}
        {tiles.length === 0 && (
          <span className="text-base text-ink/60">Нажимайте на слова ниже</span>
        )}
        {tiles.map((tile, index) => (
          <button
            key={index}
            type="button"
            aria-label={`Убрать «${words[index]?.text ?? ''}»`}
            onClick={() => remove(index)}
            className={`rounded-lg border-2 border-ink px-2 py-0.5 font-display text-base font-bold uppercase ${
              tile.kind === 'hand' ? 'bg-butter' : 'bg-chalk'
            }`}
          >
            {words[index]?.text}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-sm text-chalk/70">
        <span>Нажмите на слово в заголовке, чтобы убрать его</span>
        <span className={length > NEWS_HEADLINE_MAX_LENGTH ? 'text-radish' : ''}>
          {length}/{NEWS_HEADLINE_MAX_LENGTH}
        </span>
      </div>

      <Hand hand={state.hand} used={used} disabled={locked || full} onPick={add} />

      <div className="flex flex-col gap-2">
        <span className="text-sm text-chalk/75">Связки и знаки — сколько угодно</span>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {NEWS_GLUE_WORDS.map((text) => (
            <button
              key={text}
              type="button"
              disabled={locked || full}
              onClick={() => add({ kind: 'glue', text })}
              className={`${tileBase} shrink-0 bg-ink/40 text-chalk`}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {NEWS_PUNCTUATION.map((text) => (
            <button
              key={text}
              type="button"
              aria-label={`Знак ${text}`}
              disabled={locked || full}
              onClick={() => add({ kind: 'punct', text })}
              className={`${tileBase} min-w-12 bg-ink/40 text-chalk`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className={primaryButton}
        disabled={!printable || locked}
        onClick={submit}
      >
        {timeUp ? 'Время вышло' : 'Сдать в печать'}
      </button>
    </div>
  );
}

function Hand({
  hand,
  used,
  disabled,
  onPick,
}: {
  hand: NewsHandWord[];
  used: Set<string>;
  disabled: boolean;
  onPick: (tile: NewsTile) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-chalk/75">Ваши слова</span>
      <ul aria-label="Ваши слова" className="flex flex-wrap gap-2">
        {hand.map((word) => (
          <li key={word.id}>
            <button
              type="button"
              disabled={disabled || used.has(word.id)}
              onClick={() => onPick({ kind: 'hand', wordId: word.id })}
              className={`${tileBase} bg-chalk text-ink`}
            >
              {word.text}
            </button>
          </li>
        ))}
      </ul>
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
      <p className="text-lg text-chalk/85">
        Из {state.playerCount}. {state.score} {pointsWord(state.score)}.
      </p>
      {titles.length > 0 && (
        <p className="font-display text-xl text-radish">{titles.join(' · ')}</p>
      )}
    </div>
  );
}
