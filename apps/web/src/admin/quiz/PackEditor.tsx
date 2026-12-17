import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  QUIZ_LIMITS,
  QUIZ_OPTION_COUNT,
  type QuizPack,
  type QuizQuestionData,
} from '@freepotato/protocol';
import { OPTION_LETTERS } from '../../games/quiz/letters.ts';
import { adminErrorMessage, quizAdmin } from '../api.ts';
import { MediaField } from '../MediaField.tsx';
import { questionsWord } from './PackList.tsx';
import { card, field, iconButton, primaryButton, secondaryButton } from '../ui.ts';

interface DraftQuestion extends QuizQuestionData {
  /** Local React key; not saved. */
  uid: string;
}

interface Draft {
  title: string;
  description: string;
  questions: DraftQuestion[];
}

let nextUid = 0;
const uid = () => `q${++nextUid}`;

const blankQuestion = (): DraftQuestion => ({
  uid: uid(),
  text: '',
  options: Array.from({ length: QUIZ_OPTION_COUNT }, () => ''),
  correct: 0,
  image: null,
  audio: null,
});

function toDraft(pack: QuizPack): Draft {
  return {
    title: pack.title,
    description: pack.description,
    questions: pack.questions.map((question) => ({ ...question, uid: uid() })),
  };
}

/** The pack as the server stores it: trimmed, without local keys. */
function toContent(draft: Draft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    questions: draft.questions.map((question) => ({
      text: question.text.trim(),
      options: question.options.map((option) => option.trim()),
      correct: question.correct,
      image: question.image,
      audio: question.audio,
    })),
  };
}

function questionProblems(question: DraftQuestion): string[] {
  const problems: string[] = [];
  if (!question.text.trim()) problems.push('нет текста вопроса');
  if (question.options.some((option) => !option.trim())) problems.push('заполнены не все варианты');
  return problems;
}

type Status =
  { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string };

/** Editor of one quiz pack: title, description and the questions with their media. */
export function PackEditor() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [pack, setPack] = useState<QuizPack | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedJson, setSavedJson] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [showProblems, setShowProblems] = useState(false);

  useEffect(() => {
    let cancelled = false;
    quizAdmin('packs.get', { id })
      .then((loaded) => {
        if (cancelled) return;
        const initial = toDraft(loaded);
        setPack(loaded);
        setDraft(initial);
        setSavedJson(JSON.stringify(toContent(initial)));
      })
      .catch((failure: unknown) => {
        if (!cancelled) setLoadError(adminErrorMessage(failure));
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const content = useMemo(() => (draft ? toContent(draft) : null), [draft]);
  const dirty = content !== null && JSON.stringify(content) !== savedJson;
  const problems = useMemo(
    () => new Map(draft?.questions.map((question) => [question.uid, questionProblems(question)])),
    [draft],
  );
  const invalidCount = [...problems.values()].filter((list) => list.length > 0).length;
  const titleMissing = draft !== null && draft.title.trim() === '';

  // Closing the tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useCallback(async () => {
    if (!content || status.kind === 'saving') return;
    if (invalidCount > 0 || titleMissing) {
      setShowProblems(true);
      setStatus({ kind: 'error', message: 'Исправьте отмеченные поля, затем сохраните.' });
      return;
    }
    setStatus({ kind: 'saving' });
    try {
      await quizAdmin('packs.save', { id, ...content });
      setSavedJson(JSON.stringify(content));
      setShowProblems(false);
      setStatus({ kind: 'saved' });
    } catch (failure) {
      setStatus({ kind: 'error', message: adminErrorMessage(failure) });
    }
  }, [content, id, invalidCount, status.kind, titleMissing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  if (loadError) {
    return (
      <div>
        <p role="alert" className="font-semibold text-radish">
          {loadError}
        </p>
        <Link to="/admin/quiz/packs" className={`${secondaryButton} mt-4 inline-block`}>
          К списку наборов
        </Link>
      </div>
    );
  }
  if (!draft || !pack || !content) return <p className="text-ink/60">Загрузка…</p>;

  const update = (change: (current: Draft) => Draft) => {
    setDraft((current) => (current ? change(current) : current));
    setStatus((current) => (current.kind === 'saving' ? current : { kind: 'idle' }));
  };
  const updateQuestion = (questionUid: string, patch: Partial<QuizQuestionData>) =>
    update((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.uid === questionUid ? { ...question, ...patch } : question,
      ),
    }));
  const move = (index: number, delta: number) =>
    update((current) => {
      const questions = [...current.questions];
      const [moved] = questions.splice(index, 1);
      if (moved) questions.splice(index + delta, 0, moved);
      return { ...current, questions };
    });
  const remove = (index: number) => {
    const question = draft.questions[index];
    if (question?.text.trim() && !window.confirm(`Удалить вопрос ${index + 1}?`)) return;
    update((current) => ({
      ...current,
      questions: current.questions.filter((_, position) => position !== index),
    }));
  };
  const add = () =>
    update((current) => ({ ...current, questions: [...current.questions, blankQuestion()] }));

  const leave = () => {
    if (dirty && !window.confirm('Есть несохранённые изменения. Уйти без сохранения?')) return;
    void navigate('/admin/quiz/packs');
  };

  const exportFile = () => {
    const file = new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = `${pack.slug}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const count = draft.questions.length;
  return (
    <div className="flex flex-col gap-6 pb-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={secondaryButton} onClick={leave}>
          ← Все наборы
        </button>
        <span className="flex-1" />
        <button type="button" className={secondaryButton} onClick={exportFile}>
          Скачать JSON
        </button>
      </div>

      <section className={`${card} flex flex-col gap-4`} aria-label="О наборе">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Название</span>
          <input
            className={`${field} font-display text-xl font-bold`}
            value={draft.title}
            maxLength={QUIZ_LIMITS.titleLength}
            aria-invalid={showProblems && titleMissing}
            onChange={(event) => update((current) => ({ ...current, title: event.target.value }))}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Описание (необязательно)</span>
          <input
            className={field}
            value={draft.description}
            maxLength={QUIZ_LIMITS.descriptionLength}
            onChange={(event) =>
              update((current) => ({ ...current, description: event.target.value }))
            }
          />
        </label>
      </section>

      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl font-bold">
          {count} {questionsWord(count)}
        </h2>
        {count === 0 && (
          <p className="text-sm text-ink/70">Пустой набор не показывается в лобби.</p>
        )}
      </div>

      <ol className="flex flex-col gap-4" aria-label="Вопросы">
        {draft.questions.map((question, index) => (
          <QuestionCard
            key={question.uid}
            question={question}
            index={index}
            total={count}
            problems={showProblems ? (problems.get(question.uid) ?? []) : []}
            onChange={(patch) => updateQuestion(question.uid, patch)}
            onMove={(delta) => move(index, delta)}
            onRemove={() => remove(index)}
          />
        ))}
      </ol>

      <button
        type="button"
        className={`${secondaryButton} self-start`}
        onClick={add}
        disabled={count >= QUIZ_LIMITS.questionsPerPack}
      >
        + Добавить вопрос
      </button>

      <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-4 border-t-2 border-ink/10 bg-chalk/95 px-5 py-3 backdrop-blur">
        <p
          role="status"
          className={`flex-1 text-sm ${status.kind === 'error' ? 'font-semibold text-radish' : 'text-ink/70'}`}
        >
          {status.kind === 'error'
            ? status.message
            : status.kind === 'saving'
              ? 'Сохраняем…'
              : dirty
                ? 'Есть несохранённые изменения'
                : status.kind === 'saved'
                  ? 'Сохранено. Новые игры уже берут вопросы отсюда.'
                  : 'Изменений нет'}
        </p>
        <button
          type="button"
          className={primaryButton}
          disabled={!dirty || status.kind === 'saving'}
          onClick={() => void save()}
          title="Ctrl+S"
        >
          Сохранить
        </button>
      </div>
    </div>
  );
}

function QuestionCard({
  question,
  index,
  total,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  question: DraftQuestion;
  index: number;
  total: number;
  problems: string[];
  onChange: (patch: Partial<QuizQuestionData>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const number = index + 1;
  const textMissing = problems.length > 0 && !question.text.trim();
  return (
    <li className={`${card} flex flex-col gap-4`} aria-label={`Вопрос ${number}`}>
      <div className="flex items-center gap-2">
        <span className="font-display text-lg font-bold text-ultra">{number}</span>
        {problems.length > 0 && (
          <span className="text-sm font-semibold text-radish">{problems.join(', ')}</span>
        )}
        <span className="flex-1" />
        <button
          type="button"
          className={iconButton}
          onClick={() => onMove(-1)}
          disabled={index === 0}
          aria-label={`Поднять вопрос ${number}`}
          title="Выше"
        >
          ↑
        </button>
        <button
          type="button"
          className={iconButton}
          onClick={() => onMove(1)}
          disabled={index === total - 1}
          aria-label={`Опустить вопрос ${number}`}
          title="Ниже"
        >
          ↓
        </button>
        <button
          type="button"
          className={`${iconButton} hover:text-radish`}
          onClick={onRemove}
          aria-label={`Удалить вопрос ${number}`}
          title="Удалить"
        >
          ✕
        </button>
      </div>

      <label className="flex flex-col gap-1">
        <span className="sr-only">Текст вопроса {number}</span>
        <textarea
          className={`${field} min-h-16 resize-y text-lg font-semibold`}
          value={question.text}
          maxLength={QUIZ_LIMITS.questionLength}
          placeholder="Текст вопроса"
          rows={2}
          aria-invalid={textMissing}
          autoFocus={question.text === '' && question.options.every((option) => option === '')}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </label>

      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm text-ink/70">
          Варианты ответа — отметьте правильный кружком
        </legend>
        {question.options.map((option, optionIndex) => {
          const correct = question.correct === optionIndex;
          const letter = OPTION_LETTERS[optionIndex] ?? '';
          return (
            <div
              key={optionIndex}
              className={`flex items-center gap-2 rounded-xl border-2 p-1.5 pl-2 ${
                correct ? 'border-correct bg-correct/15' : 'border-transparent'
              }`}
            >
              <input
                type="radio"
                name={`correct-${question.uid}`}
                className="size-5 accent-ink"
                checked={correct}
                onChange={() => onChange({ correct: optionIndex })}
                aria-label={`Вариант ${letter} правильный`}
              />
              <span className="w-5 font-display font-bold">{letter}</span>
              <input
                className={field}
                value={option}
                maxLength={QUIZ_LIMITS.optionLength}
                placeholder={`Вариант ${letter}`}
                aria-label={`Вариант ${letter} вопроса ${number}`}
                aria-invalid={problems.length > 0 && !option.trim()}
                onChange={(event) =>
                  onChange({
                    options: question.options.map((value, position) =>
                      position === optionIndex ? event.target.value : value,
                    ),
                  })
                }
              />
            </div>
          );
        })}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <MediaField
          kind="image"
          value={question.image}
          questionNumber={number}
          onChange={(image) => onChange({ image })}
        />
        <MediaField
          kind="audio"
          value={question.audio}
          questionNumber={number}
          onChange={(audio) => onChange({ audio })}
        />
      </div>
    </li>
  );
}
