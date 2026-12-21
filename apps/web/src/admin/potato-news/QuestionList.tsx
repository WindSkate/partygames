import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  NEWS_LIMITS,
  NEWS_PLAYER_PLACEHOLDER,
  type NewsAdminPayload,
  type NewsQuestion,
} from '@freepotato/protocol';
import { adminErrorMessage, newsAdmin } from '../api.ts';
import { card, dangerButton, field, primaryButton } from '../ui.ts';

/** Questions a full game of 8 players on 4 rounds asks without repeats. */
const FULL_GAME_QUESTIONS = 2 * 8 * 4;

/** Lines of the add form: trimmed, empty ones dropped. */
function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** Interview questions of Potato News: add (several at once), edit, switch, delete. */
export function QuestionList() {
  const [questions, setQuestions] = useState<NewsQuestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    newsAdmin('questions.list', {})
      .then((result) => {
        setQuestions(result.questions);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const drafted = lines(draft);
  const tooLong = drafted.filter((line) => line.length > NEWS_LIMITS.questionLength);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (drafted.length === 0 || tooLong.length > 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { questions: added } = await newsAdmin('questions.create', { texts: drafted });
      setQuestions((current) => [...(current ?? []), ...added]);
      setDraft('');
      const skipped = drafted.length - added.length;
      if (skipped > 0) setNotice(`Уже были в списке и не добавлены: ${String(skipped)}.`);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const save = async (
    question: NewsQuestion,
    change: Omit<NewsAdminPayload<'questions.update'>, 'id'>,
  ) => {
    setError(null);
    // The switch moves at once; the server's answer then confirms it.
    setQuestions(
      (current) =>
        current?.map((entry) => (entry.id === question.id ? { ...entry, ...change } : entry)) ??
        null,
    );
    try {
      const saved = await newsAdmin('questions.update', { id: question.id, ...change });
      setQuestions(
        (current) => current?.map((entry) => (entry.id === saved.id ? saved : entry)) ?? null,
      );
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const remove = async (question: NewsQuestion) => {
    if (!window.confirm(`Удалить вопрос «${question.text}»? Это нельзя отменить.`)) return;
    setError(null);
    try {
      await newsAdmin('questions.delete', { id: question.id });
      setQuestions((current) => current?.filter((entry) => entry.id !== question.id) ?? null);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    }
  };

  const enabled = questions?.filter((question) => question.enabled).length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Вопросы интервью</h1>
        <p className="mt-1 max-w-2xl text-ink/70">
          В начале раунда каждый игрок отвечает на два случайных вопроса из включённых, из ответов
          потом собираются заголовки. <code className="font-mono">{NEWS_PLAYER_PLACEHOLDER}</code>{' '}
          подставляет имя другого игрока: «Что {NEWS_PLAYER_PLACEHOLDER} делает по выходным?». Новые
          игры сразу берут изменения.
        </p>
      </div>

      <form className={`${card} flex flex-col gap-3`} onSubmit={(event) => void add(event)}>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Новые вопросы — по одному на строку</span>
          <textarea
            className={`${field} min-h-24`}
            value={draft}
            rows={3}
            placeholder={'Чем пахнет понедельник?\nЧто {player} прячет в холодильнике?'}
            onChange={(event) => setDraft(event.target.value)}
            aria-invalid={tooLong.length > 0}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className={primaryButton}
            disabled={
              busy ||
              drafted.length === 0 ||
              tooLong.length > 0 ||
              drafted.length > NEWS_LIMITS.questionsPerRequest
            }
          >
            {drafted.length > 1 ? `Добавить ${String(drafted.length)}` : 'Добавить'}
          </button>
          {tooLong.length > 0 && (
            <span className="text-sm font-semibold text-radish">
              Длиннее {NEWS_LIMITS.questionLength} символов: «{tooLong[0]}»
            </span>
          )}
          {drafted.length > NEWS_LIMITS.questionsPerRequest && (
            <span className="text-sm font-semibold text-radish">
              За раз — не больше {NEWS_LIMITS.questionsPerRequest}.
            </span>
          )}
        </div>
      </form>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
      {notice && <p className="text-ink/70">{notice}</p>}
      {questions === null && !error && <p className="text-ink/60">Загрузка…</p>}

      {questions && (
        <>
          <p className="text-sm text-ink/60">
            Включено {enabled} из {questions.length}.{' '}
            {enabled === 0
              ? 'Все вопросы выключены — игра спросит «Расскажи что-нибудь о себе».'
              : enabled < FULL_GAME_QUESTIONS
                ? `В большой игре (8 игроков, 4 раунда) вопросы начнут повторяться: ей нужно ${String(FULL_GAME_QUESTIONS)}.`
                : ''}
          </p>
          {questions.length > 0 && (
            <ul className="flex flex-col gap-3" aria-label="Вопросы">
              {questions.map((question) => (
                <QuestionRow
                  // A saved change from the server resets the row's local text.
                  key={`${question.id}:${question.text}`}
                  question={question}
                  onSave={(change) => void save(question, change)}
                  onRemove={() => void remove(question)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function QuestionRow({
  question,
  onSave,
  onRemove,
}: {
  question: NewsQuestion;
  onSave: (change: { text?: string; enabled?: boolean }) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(question.text);
  const commit = () => {
    const trimmed = text.trim();
    if (trimmed === '') setText(question.text);
    else if (trimmed !== question.text) onSave({ text: trimmed });
  };

  return (
    <li
      className={`${card} flex flex-wrap items-center gap-3 ${question.enabled ? '' : 'opacity-60'}`}
    >
      <input
        className={`${field} min-w-64 flex-1`}
        value={text}
        maxLength={NEWS_LIMITS.questionLength}
        aria-label="Текст вопроса"
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <label className="flex items-center gap-2 py-2 font-semibold">
        <input
          type="checkbox"
          className="size-5 accent-ultra"
          checked={question.enabled}
          onChange={(event) => onSave({ enabled: event.target.checked })}
        />
        В игре
      </label>
      <button
        type="button"
        className={dangerButton}
        onClick={onRemove}
        aria-label={`Удалить вопрос «${question.text}»`}
      >
        Удалить
      </button>
    </li>
  );
}
