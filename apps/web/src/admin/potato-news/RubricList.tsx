import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { NEWS_LIMITS, type NewsRubric } from '@freepotato/protocol';
import { adminErrorMessage, newsAdmin } from '../api.ts';
import { card, dangerButton, field, primaryButton } from '../ui.ts';

type RubricChange = { section?: string; leadIn?: string | null; enabled?: boolean };

/** Newspaper sections of the regular rounds: add, edit, switch, delete. */
export function RubricList() {
  const [rubrics, setRubrics] = useState<NewsRubric[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState('');
  const [leadIn, setLeadIn] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    newsAdmin('rubrics.list', {})
      .then((result) => {
        setRubrics(result.rubrics);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (section.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      const rubric = await newsAdmin('rubrics.create', { section, leadIn });
      setRubrics((current) => [...(current ?? []), rubric]);
      setSection('');
      setLeadIn('');
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const save = async (rubric: NewsRubric, change: RubricChange) => {
    setError(null);
    // The switch moves at once; the server's answer then confirms it.
    setRubrics(
      (current) =>
        current?.map((entry) => (entry.id === rubric.id ? { ...entry, ...change } : entry)) ?? null,
    );
    try {
      const saved = await newsAdmin('rubrics.update', { id: rubric.id, ...change });
      setRubrics(
        (current) => current?.map((entry) => (entry.id === saved.id ? saved : entry)) ?? null,
      );
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const remove = async (rubric: NewsRubric) => {
    if (!window.confirm(`Удалить рубрику «${rubric.section}»? Это нельзя отменить.`)) return;
    setError(null);
    try {
      await newsAdmin('rubrics.delete', { id: rubric.id });
      setRubrics((current) => current?.filter((entry) => entry.id !== rubric.id) ?? null);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    }
  };

  const enabled = rubrics?.filter((rubric) => rubric.enabled).length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Рубрики</h1>
        <p className="mt-1 max-w-2xl text-ink/70">
          Каждый раунд, кроме последнего, получает случайную рубрику из включённых. Подводка —
          начало заголовка, которое игроки продолжают: «ЭКОНОМИКА · Курс рубля упал, потому что…».
          Последний раунд всегда «ГЛАВНАЯ НОВОСТЬ», без подводки.
        </p>
      </div>

      <form
        className={`${card} flex flex-wrap items-end gap-3`}
        onSubmit={(event) => void add(event)}
      >
        <label className="flex w-48 flex-col gap-1">
          <span className="text-sm font-semibold">Рубрика</span>
          <input
            className={`${field} uppercase`}
            value={section}
            maxLength={NEWS_LIMITS.sectionLength}
            placeholder="НАУКА"
            onChange={(event) => setSection(event.target.value)}
          />
        </label>
        <label className="flex min-w-64 flex-1 flex-col gap-1">
          <span className="text-sm font-semibold">Подводка (необязательно)</span>
          <input
            className={field}
            value={leadIn}
            maxLength={NEWS_LIMITS.leadInLength}
            placeholder="Учёные доказали, что"
            onChange={(event) => setLeadIn(event.target.value)}
          />
        </label>
        <button type="submit" className={primaryButton} disabled={busy || section.trim() === ''}>
          Добавить
        </button>
      </form>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
      {rubrics === null && !error && <p className="text-ink/60">Загрузка…</p>}

      {rubrics && (
        <>
          <p className="text-sm text-ink/60">
            Включено {enabled} из {rubrics.length}.{' '}
            {enabled === 0
              ? 'Все рубрики выключены — обычные раунды пойдут под рубрикой «СРОЧНО».'
              : enabled < 3
                ? 'В игре на 4 раунда рубрики повторятся: нужно хотя бы 3.'
                : ''}
          </p>
          {rubrics.length > 0 && (
            <ul className="flex flex-col gap-3" aria-label="Рубрики">
              {rubrics.map((rubric) => (
                <RubricRow
                  // A saved change from the server resets the row's local text.
                  key={`${rubric.id}:${rubric.section}:${rubric.leadIn ?? ''}`}
                  rubric={rubric}
                  onSave={(change) => void save(rubric, change)}
                  onRemove={() => void remove(rubric)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function RubricRow({
  rubric,
  onSave,
  onRemove,
}: {
  rubric: NewsRubric;
  onSave: (change: RubricChange) => void;
  onRemove: () => void;
}) {
  const [section, setSection] = useState(rubric.section);
  const [leadIn, setLeadIn] = useState(rubric.leadIn ?? '');
  const commitSection = () => {
    const trimmed = section.trim().toUpperCase();
    if (trimmed === '') setSection(rubric.section);
    else if (trimmed !== rubric.section) onSave({ section: trimmed });
  };
  const commitLeadIn = () => {
    const trimmed = leadIn.trim();
    if (trimmed !== (rubric.leadIn ?? '')) onSave({ leadIn: trimmed === '' ? null : trimmed });
  };
  const blurOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
  };

  return (
    <li
      className={`${card} flex flex-wrap items-center gap-3 ${rubric.enabled ? '' : 'opacity-60'}`}
    >
      <input
        className={`${field} max-w-48 font-display font-bold uppercase`}
        value={section}
        maxLength={NEWS_LIMITS.sectionLength}
        aria-label="Название рубрики"
        onChange={(event) => setSection(event.target.value)}
        onBlur={commitSection}
        onKeyDown={blurOnEnter}
      />
      <input
        className={`${field} min-w-56 flex-1`}
        value={leadIn}
        maxLength={NEWS_LIMITS.leadInLength}
        placeholder="Без подводки"
        aria-label={`Подводка рубрики «${rubric.section}»`}
        onChange={(event) => setLeadIn(event.target.value)}
        onBlur={commitLeadIn}
        onKeyDown={blurOnEnter}
      />
      <label className="flex items-center gap-2 py-2 font-semibold">
        <input
          type="checkbox"
          className="size-5 accent-ultra"
          checked={rubric.enabled}
          onChange={(event) => onSave({ enabled: event.target.checked })}
        />
        В игре
      </label>
      <button
        type="button"
        className={dangerButton}
        onClick={onRemove}
        aria-label={`Удалить рубрику «${rubric.section}»`}
      >
        Удалить
      </button>
    </li>
  );
}
