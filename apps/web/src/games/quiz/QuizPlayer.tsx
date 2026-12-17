import { useState } from 'react';
import { QuizPlayerViewSchema, type QuizPlayerView } from '@freepotato/protocol';
import { useCountdown } from '../../lib/clock.ts';
import { pointsWord } from '../../lib/plural.ts';
import { primaryButton } from '../../ui/buttons.ts';
import type { GamePlayerProps } from '../registry.ts';
import { OPTION_LETTERS } from './letters.ts';

/** Quiz controls on a player's phone. */
export default function QuizPlayer({ view, sendInput }: GamePlayerProps) {
  const parsed = QuizPlayerViewSchema.safeParse(view);
  if (!parsed.success) return <p className="text-center text-chalk/80">Игра загружается…</p>;
  const state = parsed.data;

  switch (state.phase) {
    case 'intro':
      return (
        <Message title="Приготовьтесь!" text={`Вопросов: ${state.total}. Смотрите на экран.`} />
      );
    case 'question':
      // Keyed by question so the local selection resets for every new question.
      return <Question key={state.index} state={state} sendInput={sendInput} />;
    case 'reveal':
      return <Reveal state={state} />;
    case 'final':
      return (
        <Message
          title={state.rank === 1 ? 'Вы победили!' : `${state.rank}-е место`}
          text={`Из ${state.playerCount}. ${state.score} ${pointsWord(state.score)}, верных ответов: ${state.correct} из ${state.total}.`}
        />
      );
  }
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-3 py-6 text-center">
      <h2 className="font-display text-4xl font-extrabold text-butter">{title}</h2>
      <p className="text-lg text-chalk/85">{text}</p>
    </div>
  );
}

const optionBase =
  'flex w-full items-center gap-3 rounded-2xl border-4 px-4 py-3 text-left text-lg font-semibold text-ink outline-none focus-visible:ring-4 focus-visible:ring-radish';

function Letter({ index }: { index: number }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink font-display text-base font-bold text-chalk">
      {OPTION_LETTERS[index]}
    </span>
  );
}

function Question({
  state,
  sendInput,
}: {
  state: Extract<QuizPlayerView, { phase: 'question' }>;
  sendInput: (payload: unknown) => void;
}) {
  const [selected, setSelected] = useState<number | null>(state.pickedIndex);
  const left = useCountdown(state.deadline);
  const confirmed = state.answeredIndex !== null;
  const timeUp = left === 0;
  const locked = confirmed || timeUp || !state.canAnswer;
  const chosen = state.answeredIndex ?? selected;

  const select = (index: number) => {
    setSelected(index);
    // The server keeps the selection and counts it if time runs out before confirming.
    sendInput({ type: 'pick', questionIndex: state.index, optionIndex: index });
  };

  const confirm = () => {
    if (selected === null || locked) return;
    sendInput({ type: 'answer', questionIndex: state.index, optionIndex: selected });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-chalk/80">
        <span>
          Вопрос {state.index + 1} из {state.total}
        </span>
        <span
          className={`font-display text-xl font-bold tabular-nums ${left <= 5000 ? 'text-radish' : 'text-butter'}`}
        >
          {Math.ceil(left / 1000)} с
        </span>
      </div>
      <h2 className="font-display text-xl leading-snug font-bold">{state.text}</h2>

      {!state.canAnswer ? (
        <p className="rounded-2xl bg-ink/40 p-4 text-lg">
          Вы вошли во время вопроса. Отвечать можно будет со следующего.
          {state.score > 0 &&
            ` Чтобы было честно, вы начинаете с ${state.score} ${pointsWord(state.score)}, как у последнего в таблице.`}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-3" role="radiogroup" aria-label="Варианты ответа">
            {state.options.map((option, index) => (
              <li key={index}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={chosen === index}
                  disabled={locked}
                  onClick={() => select(index)}
                  className={`${optionBase} border-ink ${chosen === index ? 'bg-butter' : 'bg-chalk'} ${
                    locked && chosen !== index ? 'opacity-50' : ''
                  }`}
                >
                  <Letter index={index} />
                  {option}
                </button>
              </li>
            ))}
          </ul>

          {confirmed ? (
            <p className="text-center text-lg text-chalk/85">Ответ принят. Ждём остальных.</p>
          ) : timeUp ? (
            <p className="text-center text-lg text-chalk/85">Время вышло.</p>
          ) : (
            <button
              type="button"
              className={primaryButton}
              disabled={selected === null}
              onClick={confirm}
            >
              Подтвердить ответ
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Reveal({ state }: { state: Extract<QuizPlayerView, { phase: 'reveal' }> }) {
  const answered = state.answeredIndex !== null;
  const right = answered && state.answeredIndex === state.correctIndex;
  const verdict = !answered
    ? 'Без ответа'
    : right
      ? `+${state.gained} ${pointsWord(state.gained)}`
      : 'Мимо';

  return (
    <div className="flex flex-col gap-4">
      <h2
        className={`text-center font-display text-4xl font-extrabold ${
          right ? 'text-correct' : answered ? 'text-wrong' : 'text-chalk/80'
        }`}
      >
        {verdict}
      </h2>
      <ul className="flex flex-col gap-3">
        {state.options.map((option, index) => {
          const mine = index === state.answeredIndex;
          const correct = index === state.correctIndex;
          const color = mine ? (correct ? 'bg-correct' : 'bg-wrong') : 'bg-chalk';
          const outline = correct && !mine ? 'border-correct' : 'border-ink';
          return (
            <li
              key={index}
              className={`${optionBase} ${color} ${outline} ${!mine && !correct ? 'opacity-45' : ''}`}
            >
              <Letter index={index} />
              {option}
            </li>
          );
        })}
      </ul>
      <p className="text-center text-lg text-chalk/85">
        Всего: {state.score} {pointsWord(state.score)}
      </p>
    </div>
  );
}
