import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  NEWS_LIMITS,
  NEWS_TUTORIAL_MAX_LINES,
  mediaUrl,
  type NewsTutorialStep,
  type NewsTutorialStepId,
} from '@freepotato/protocol';
import { adminErrorMessage, newsAdmin, uploadMedia } from '../api.ts';
import { card, dangerButton, field, primaryButton, secondaryButton } from '../ui.ts';

/** Where each step comes up in a game. */
const STEP_INFO: Record<NewsTutorialStepId, { name: string; when: string }> = {
  welcome: { name: 'Приветствие', when: 'В начале игры, вместо заставки' },
  interview: { name: 'Интервью', when: 'Перед первым интервью' },
  layout: { name: 'Вёрстка', when: 'Перед первой вёрсткой' },
  vote: { name: 'Голосование', when: 'Перед первым голосованием' },
  scoring: { name: 'Очки', when: 'Перед первыми итогами раунда' },
  final: { name: 'Финал', when: 'Перед последним раундом' },
};

const audioAccept = Object.entries(MEDIA_TYPES)
  .filter(([, type]) => type.kind === 'audio')
  .flatMap(([contentType, type]) => [contentType, `.${type.extension}`])
  .join(',');

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} с`;

/** The duration of an audio file, read by the browser before upload. */
function audioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (result: number | null) => {
      URL.revokeObjectURL(url);
      if (result === null) reject(new Error('unreadable'));
      else resolve(result);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () =>
      done(Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

/** The tutorial of Potato News: texts of each step and what reads them aloud. */
export function TutorialList() {
  const [steps, setSteps] = useState<NewsTutorialStep[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    newsAdmin('tutorial.list', {})
      .then((result) => {
        setSteps(result.steps);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const replace = (saved: NewsTutorialStep) =>
    setSteps(
      (current) => current?.map((step) => (step.step === saved.step ? saved : step)) ?? null,
    );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Обучение</h1>
        <p className="mt-1 max-w-2xl text-ink/70">
          С настройкой «Обучение» в лобби игра объясняет каждое правило вслух прямо перед моментом,
          к которому оно относится, — один раз за игру. Капитан может перейти дальше или пропустить
          обучение на телефоне. Текст для голоса читает голос сайта; вместо него можно загрузить
          свою запись. Без озвучки шаг держится 8 секунд.
        </p>
      </div>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
      {steps === null && !error && <p className="text-ink/60">Загрузка…</p>}
      {steps?.map((step, index) => (
        <StepCard
          // A saved change from the server resets the card's local text.
          key={`${step.step}:${step.title}:${step.text}:${step.script}`}
          number={index + 1}
          step={step}
          onSaved={replace}
          onError={setError}
        />
      ))}
    </div>
  );
}

function StepCard({
  number,
  step,
  onSaved,
  onError,
}: {
  number: number;
  step: NewsTutorialStep;
  onSaved: (step: NewsTutorialStep) => void;
  onError: (message: string | null) => void;
}) {
  const [title, setTitle] = useState(step.title);
  const [text, setText] = useState(step.text);
  const [script, setScript] = useState(step.script);
  const [busy, setBusy] = useState(false);
  const headingId = useId();
  const info = STEP_INFO[step.step];

  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const tooManyLines = lines.length > NEWS_TUTORIAL_MAX_LINES;
  const dirty = title !== step.title || text !== step.text || script !== step.script;
  const valid = title.trim() !== '' && lines.length > 0 && !tooManyLines && script.trim() !== '';

  const update = async (change: Parameters<typeof newsAdmin<'tutorial.update'>>[1]) => {
    setBusy(true);
    onError(null);
    try {
      onSaved(await newsAdmin('tutorial.update', change));
    } catch (failure) {
      onError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const change: { title?: string; text?: string; script?: string } = {};
    if (title !== step.title) change.title = title;
    if (text !== step.text) change.text = text;
    if (script !== step.script) change.script = script;
    void update({ step: step.step, ...change });
  };

  return (
    <section
      className={`${card} flex flex-col gap-4 ${step.enabled ? '' : 'opacity-60'}`}
      aria-labelledby={headingId}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={headingId} className="font-display text-xl font-bold">
            {number}. {info.name}
          </h2>
          <p className="text-sm text-ink/60">{info.when}</p>
        </div>
        <label className="flex items-center gap-2 py-1 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-ultra"
            checked={step.enabled}
            disabled={busy}
            onChange={(event) => void update({ step: step.step, enabled: event.target.checked })}
          />
          В игре
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Заголовок на экране</span>
        <input
          className={field}
          value={title}
          maxLength={NEWS_LIMITS.tutorialTitleLength}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">
          Текст на экране и телефонах — до {NEWS_TUTORIAL_MAX_LINES} строк
        </span>
        <textarea
          className={`${field} min-h-20`}
          rows={3}
          value={text}
          maxLength={NEWS_LIMITS.tutorialTextLength}
          aria-invalid={tooManyLines}
          onChange={(event) => setText(event.target.value)}
        />
        {tooManyLines && (
          <span className="text-sm font-semibold text-radish">
            Строк {lines.length}, а помещается {NEWS_TUTORIAL_MAX_LINES}.
          </span>
        )}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Текст для голоса</span>
        <textarea
          className={`${field} min-h-24`}
          rows={3}
          value={script}
          maxLength={NEWS_LIMITS.tutorialScriptLength}
          onChange={(event) => setScript(event.target.value)}
        />
        <span className="text-xs text-ink/50 tabular-nums">
          {script.length}/{NEWS_LIMITS.tutorialScriptLength}
        </span>
      </label>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={primaryButton}
          disabled={busy || !dirty || !valid}
          onClick={save}
        >
          Сохранить
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={busy || !dirty}
          onClick={() => {
            setTitle(step.title);
            setText(step.text);
            setScript(step.script);
          }}
        >
          Отменить
        </button>
      </div>

      <Voice step={step} scriptChanged={dirty && script !== step.script} onUpdate={update} />
    </section>
  );
}

/** What reads the step aloud: an uploaded recording or the site's voice. */
function Voice({
  step,
  scriptChanged,
  onUpdate,
}: {
  step: NewsTutorialStep;
  scriptChanged: boolean;
  onUpdate: (change: {
    step: NewsTutorialStepId;
    audio: { key: string; durationMs: number } | null;
  }) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const name = STEP_INFO[step.step].name;

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      if (file.size > MEDIA_MAX_BYTES.audio) throw new Error('too large');
      const durationMs = await audioDuration(file);
      const media = await uploadMedia(file, 'audio');
      await onUpdate({ step: step.step, audio: { key: media.key, durationMs } });
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message === 'unreadable'
          ? 'Браузер не смог прочитать файл как звук.'
          : failure instanceof Error && failure.message === 'too large'
            ? 'Файл больше 20 МБ.'
            : adminErrorMessage(failure),
      );
    } finally {
      setBusy(false);
    }
  };

  const listen = async () => {
    setBusy(true);
    setError(null);
    try {
      const { speech } = await newsAdmin('tutorial.preview', { step: step.step });
      if (speech) setPreview(speech.url);
      else setError('Сервис озвучки не запущен: в игре шаг будет без голоса.');
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const outdated = step.audio !== null && (scriptChanged || step.audio.script !== step.script);

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-ink/20 p-3">
      <span className="text-sm font-semibold">Озвучка</span>
      {step.audio ? (
        <>
          <p className="text-sm">Своя запись, {seconds(step.audio.durationMs)}</p>
          <audio
            src={mediaUrl(step.audio.key)}
            controls
            preload="none"
            className="w-full"
            aria-label={`Запись шага «${name}»`}
          />
          {outdated && (
            <p className="text-sm font-semibold text-radish">
              Запись сделана для другого текста. Перезапишите её или удалите, чтобы читал голос
              сайта.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-sm">
            Голос сайта читает текст для голоса{scriptChanged ? ' (после сохранения)' : ''}.
          </p>
          {preview && (
            <audio
              src={preview}
              controls
              autoPlay
              className="w-full"
              aria-label={`Голос сайта: шаг «${name}»`}
            />
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!step.audio && (
          <button
            type="button"
            className={secondaryButton}
            disabled={busy || scriptChanged}
            onClick={() => void listen()}
          >
            Прослушать
          </button>
        )}
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? 'Загрузка…' : step.audio ? 'Заменить запись' : 'Загрузить свою запись'}
        </button>
        {step.audio && (
          <button
            type="button"
            className={dangerButton}
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Удалить запись шага «${name}»? Читать будет голос сайта.`)) {
                void onUpdate({ step: step.step, audio: null });
              }
            }}
          >
            Удалить запись
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={audioAccept}
          className="hidden"
          aria-label={`Запись шага «${name}»: файл`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
      </div>
      <p className="text-xs text-ink/50">
        MP3, OGG, WAV или M4A до 20 МБ. Проверьте, что лицензия голоса разрешает такое
        использование.
      </p>
      {error && <p className="text-sm font-semibold text-radish">{error}</p>}
    </div>
  );
}
