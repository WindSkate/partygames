import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MASCOT_PHRASE_MAX_LENGTH, type MascotPhrase } from '@freepotato/protocol';
import {
  adminErrorMessage,
  createMascotPhrase,
  deleteMascotPhrase,
  listMascotPhrases,
  updateMascotPhrase,
} from '../api.ts';
import { card, dangerButton, field, primaryButton } from '../ui.ts';

/** What the mascot says in the lobby: add, edit, switch on and off, delete. */
export function PhraseList() {
  const [phrases, setPhrases] = useState<MascotPhrase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listMascotPhrases()
      .then((result) => {
        setPhrases(result);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === '') return;
    setBusy(true);
    setError(null);
    try {
      const phrase = await createMascotPhrase(text);
      setPhrases((current) => [...(current ?? []), phrase]);
      setDraft('');
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const save = async (phrase: MascotPhrase, change: Partial<Omit<MascotPhrase, 'id'>>) => {
    setError(null);
    try {
      const saved = await updateMascotPhrase(phrase.id, change);
      setPhrases(
        (current) => current?.map((entry) => (entry.id === saved.id ? saved : entry)) ?? null,
      );
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const remove = async (phrase: MascotPhrase) => {
    if (!window.confirm(`Удалить фразу «${phrase.text}»? Это нельзя отменить.`)) return;
    setError(null);
    try {
      await deleteMascotPhrase(phrase.id);
      setPhrases((current) => current?.filter((entry) => entry.id !== phrase.id) ?? null);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    }
  };

  const enabled = phrases?.filter((phrase) => phrase.enabled).length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Фразы маскота</h1>
        <p className="mt-1 max-w-2xl text-ink/70">
          В лобби маскот раз в 1–5 минут говорит случайную фразу из включённых: текст появляется
          рядом с ним по буквам и держится 3 секунды. Экраны подхватывают изменения в течение
          минуты.
        </p>
      </div>

      <form
        className={`${card} flex flex-wrap items-end gap-3`}
        onSubmit={(event) => void add(event)}
      >
        <label className="flex min-w-64 flex-1 flex-col gap-1">
          <span className="text-sm font-semibold">Новая фраза</span>
          <input
            className={field}
            value={draft}
            maxLength={MASCOT_PHRASE_MAX_LENGTH}
            placeholder="Ну что, начинаем?"
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <span className="py-2 text-sm text-ink/50 tabular-nums" aria-hidden="true">
          {draft.length}/{MASCOT_PHRASE_MAX_LENGTH}
        </span>
        <button type="submit" className={primaryButton} disabled={busy || draft.trim() === ''}>
          Добавить
        </button>
      </form>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
      {phrases === null && !error && <p className="text-ink/60">Загрузка…</p>}

      {phrases &&
        (phrases.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/20 p-5 text-ink/60">
            Фраз нет — маскот молчит.
          </p>
        ) : (
          <>
            {enabled === 0 && (
              <p className="text-sm text-ink/60">Все фразы выключены — маскот молчит.</p>
            )}
            <ul className="flex flex-col gap-3" aria-label="Фразы">
              {phrases.map((phrase) => (
                <PhraseRow
                  // A saved change from the server resets the row's local text.
                  key={`${phrase.id}:${phrase.text}`}
                  phrase={phrase}
                  onSave={(change) => void save(phrase, change)}
                  onRemove={() => void remove(phrase)}
                />
              ))}
            </ul>
          </>
        ))}
    </div>
  );
}

function PhraseRow({
  phrase,
  onSave,
  onRemove,
}: {
  phrase: MascotPhrase;
  onSave: (change: Partial<Omit<MascotPhrase, 'id'>>) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(phrase.text);
  const commit = () => {
    const trimmed = text.trim();
    if (trimmed === '') setText(phrase.text);
    else if (trimmed !== phrase.text) onSave({ text: trimmed });
  };

  return (
    <li
      className={`${card} flex flex-wrap items-center gap-3 ${phrase.enabled ? '' : 'opacity-60'}`}
    >
      <input
        className={`${field} min-w-64 flex-1`}
        value={text}
        maxLength={MASCOT_PHRASE_MAX_LENGTH}
        aria-label="Текст фразы"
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
          checked={phrase.enabled}
          onChange={(event) => onSave({ enabled: event.target.checked })}
        />
        Говорит
      </label>
      <button
        type="button"
        className={dangerButton}
        onClick={onRemove}
        aria-label={`Удалить фразу «${phrase.text}»`}
      >
        Удалить
      </button>
    </li>
  );
}
