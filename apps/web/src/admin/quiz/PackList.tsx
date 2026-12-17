import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { QUIZ_LIMITS, QuizPackFileSchema, type QuizPackSummary } from '@freepotato/protocol';
import { plural } from '../../lib/plural.ts';
import { adminErrorMessage, quizAdmin } from '../api.ts';
import { card, dangerButton, field, primaryButton, secondaryButton } from '../ui.ts';

export const questionsWord = (count: number) => plural(count, ['вопрос', 'вопроса', 'вопросов']);

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

/** All question packs of the quiz: create, import, open, delete. */
export function PackList() {
  const [packs, setPacks] = useState<QuizPackSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const load = useCallback(() => {
    quizAdmin('packs.list', {})
      .then((result) => {
        setPacks(result.packs);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const create = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const pack = await quizAdmin('packs.create', { title: title.trim() });
      void navigate(`/admin/quiz/packs/${pack.id}`);
    });
  };

  const importFile = async (file: File) => {
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setError('Это не JSON-файл.');
      return;
    }
    const parsed = QuizPackFileSchema.safeParse(data);
    if (!parsed.success) {
      setError(
        'Файл не похож на набор вопросов: нужны title и questions (text, options из 4 строк, correct от 0 до 3).',
      );
      return;
    }
    const { title: packTitle, description, questions } = parsed.data;
    await run(async () => {
      const pack = await quizAdmin('packs.create', { title: packTitle, description, questions });
      void navigate(`/admin/quiz/packs/${pack.id}`);
    });
  };

  const remove = (pack: QuizPackSummary) => {
    const question = `Удалить набор «${pack.title}» (${pack.questionCount} ${questionsWord(
      pack.questionCount,
    )})? Это нельзя отменить.`;
    if (!window.confirm(question)) return;
    void run(async () => {
      await quizAdmin('packs.delete', { id: pack.id });
      setPacks((current) => current?.filter((entry) => entry.id !== pack.id) ?? null);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Наборы вопросов</h1>
          <p className="mt-1 text-ink/70">
            Квиз: из этих наборов капитан выбирает вопросы в лобби.
          </p>
        </div>
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          Импорт из JSON
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Файл набора в формате JSON"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }}
        />
      </div>

      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={create}>
        <label className="flex min-w-64 flex-1 flex-col gap-1">
          <span className="text-sm font-semibold">Новый набор</span>
          <input
            className={field}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={QUIZ_LIMITS.titleLength}
            placeholder="Например: Кино 90-х"
          />
        </label>
        <button type="submit" className={primaryButton} disabled={busy || title.trim() === ''}>
          Создать
        </button>
      </form>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}

      {packs === null && !error && <p className="text-ink/60">Загрузка…</p>}
      {packs?.length === 0 && <p className="text-ink/70">Наборов пока нет — создайте первый.</p>}

      {packs && packs.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Наборы">
          {packs.map((pack) => (
            <li key={pack.id} className={`${card} flex flex-wrap items-center gap-4`}>
              <div className="min-w-0 flex-1">
                <Link
                  to={`/admin/quiz/packs/${pack.id}`}
                  className="font-display text-lg font-bold text-ultra underline-offset-4 hover:underline"
                >
                  {pack.title}
                </Link>
                {pack.description && (
                  <p className="mt-0.5 truncate text-sm text-ink/70">{pack.description}</p>
                )}
                <p className="mt-1 text-sm text-ink/60">
                  {pack.questionCount} {questionsWord(pack.questionCount)} · изменён{' '}
                  {dateFormat.format(new Date(pack.updatedAt))}
                  {pack.questionCount === 0 && (
                    <span className="ml-2 rounded-full bg-butter px-2 py-0.5 font-semibold text-ink">
                      пустой — не виден в лобби
                    </span>
                  )}
                </p>
              </div>
              <Link to={`/admin/quiz/packs/${pack.id}`} className={secondaryButton}>
                Редактировать
              </Link>
              <button
                type="button"
                className={dangerButton}
                disabled={busy}
                onClick={() => remove(pack)}
                aria-label={`Удалить набор «${pack.title}»`}
              >
                Удалить
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
