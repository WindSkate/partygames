import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  MUSIC_BPM_RANGE,
  QUIZ_LIMITS,
  mediaUrl,
  type QuizMusicRole,
  type QuizTrack,
} from '@freepotato/protocol';
import { detectBpm } from '../../audio/bpm.ts';
import { adminErrorMessage, quizAdmin, uploadMedia } from '../api.ts';
import { card, dangerButton, field, secondaryButton } from '../ui.ts';

const audioAccept = Object.entries(MEDIA_TYPES)
  .filter(([, type]) => type.kind === 'audio')
  .flatMap(([contentType, type]) => [contentType, `.${type.extension}`])
  .join(',');

const roles: { role: QuizMusicRole; title: string; description: string }[] = [
  {
    role: 'lobby',
    title: 'Музыка лобби',
    description:
      'Играет на экране, пока игроки собираются, и на экране итогов. Каждый раз выбирается случайный трек.',
  },
  {
    role: 'game',
    title: 'Музыка игры',
    description:
      'Играет во время игры, треки перемешиваются. Если у вопроса есть свой звук, музыка плавно затихает и потом возвращается.',
  },
];

/** "Song_name-final.mp3" → "Song name-final". */
function titleFromFile(name: string): string {
  const title = name
    .replace(/\.[^.]+$/, '')
    .replace(/_+/g, ' ')
    .trim();
  return (title || 'Без названия').slice(0, QUIZ_LIMITS.trackTitleLength);
}

/** Background music of the quiz: upload, rename, set BPM, switch on and off, delete. */
export function MusicList() {
  const [tracks, setTracks] = useState<QuizTrack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<string[]>([]);

  const load = useCallback(() => {
    quizAdmin('music.list', {})
      .then((result) => {
        setTracks(result.tracks);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const replace = (track: QuizTrack) =>
    setTracks(
      (current) => current?.map((entry) => (entry.id === track.id ? track : entry)) ?? null,
    );

  const upload = async (files: File[], role: QuizMusicRole) => {
    setError(null);
    for (const file of files) {
      setUploads((current) => [...current, file.name]);
      try {
        // Tempo detection runs in the browser while the file uploads.
        const [media, bpm] = await Promise.all([uploadMedia(file, 'audio'), detectBpm(file)]);
        const track = await quizAdmin('music.create', {
          key: media.key,
          title: titleFromFile(file.name),
          role,
          bpm,
        });
        setTracks((current) => [...(current ?? []), track]);
      } catch (failure) {
        setError(`«${file.name}»: ${adminErrorMessage(failure)}`);
      } finally {
        setUploads((current) => current.filter((name) => name !== file.name));
      }
    }
  };

  const save = async (
    track: QuizTrack,
    changes: Partial<Pick<QuizTrack, 'title' | 'role' | 'enabled' | 'bpm'>>,
  ) => {
    setError(null);
    try {
      replace(await quizAdmin('music.update', { id: track.id, ...changes }));
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const remove = async (track: QuizTrack) => {
    if (!window.confirm(`Удалить трек «${track.title}»? Это нельзя отменить.`)) return;
    setError(null);
    try {
      await quizAdmin('music.delete', { id: track.id });
      setTracks((current) => current?.filter((entry) => entry.id !== track.id) ?? null);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Музыка</h1>
        <p className="mt-1 text-ink/70">
          Фоновая музыка квиза на общем экране. Громкость и выключение звука — на самом экране
          (панель появляется при движении мыши или нажатии кнопки пульта, M — без звука). Темп (BPM)
          определяется при загрузке, его можно поправить.
        </p>
      </div>

      {error && (
        <p role="alert" className="font-semibold text-radish">
          {error}
        </p>
      )}
      {uploads.length > 0 && (
        <p className="text-ink/70" role="status">
          Загружаем и слушаем темп: {uploads.join(', ')}…
        </p>
      )}
      {tracks === null && !error && <p className="text-ink/60">Загрузка…</p>}

      {tracks &&
        roles.map((section) => (
          <RoleSection
            key={section.role}
            {...section}
            tracks={tracks.filter((track) => track.role === section.role)}
            busy={uploads.length > 0}
            onUpload={(files) => void upload(files, section.role)}
            onSave={(track, changes) => void save(track, changes)}
            onRemove={(track) => void remove(track)}
          />
        ))}
    </div>
  );
}

function RoleSection({
  role,
  title,
  description,
  tracks,
  busy,
  onUpload,
  onSave,
  onRemove,
}: {
  role: QuizMusicRole;
  title: string;
  description: string;
  tracks: QuizTrack[];
  busy: boolean;
  onUpload: (files: File[]) => void;
  onSave: (track: QuizTrack, changes: Partial<QuizTrack>) => void;
  onRemove: (track: QuizTrack) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const enabled = tracks.filter((track) => track.enabled).length;

  return (
    <section className="flex flex-col gap-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 id={headingId} className="font-display text-2xl font-bold">
            {title}
          </h2>
          <p className="mt-1 text-sm text-ink/70">{description}</p>
        </div>
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          Загрузить треки
        </button>
        <input
          ref={input}
          type="file"
          accept={audioAccept}
          multiple
          className="hidden"
          aria-label={`Треки: ${title}`}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            if (files.length > 0) onUpload(files);
          }}
        />
      </div>
      <p className="text-xs text-ink/60">
        MP3, OGG, WAV, M4A или WebM до {String(Math.round(MEDIA_MAX_BYTES.audio / 1024 / 1024))} МБ.
        Можно выбрать несколько файлов.
        {tracks.length > 0 && enabled === 0 && ' Все треки выключены — музыки не будет.'}
      </p>

      {tracks.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-ink/20 p-5 text-ink/60">
          Треков нет — {role === 'lobby' ? 'в лобби' : 'во время игры'} будет тихо.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={title}>
          {tracks.map((track) => (
            <TrackRow
              // A saved change from the server resets the row's local field values.
              key={`${track.id}:${track.title}:${String(track.bpm)}`}
              track={track}
              onSave={(changes) => onSave(track, changes)}
              onRemove={() => onRemove(track)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function TrackRow({
  track,
  onSave,
  onRemove,
}: {
  track: QuizTrack;
  onSave: (changes: Partial<QuizTrack>) => void;
  onRemove: () => void;
}) {
  const [title, setTitle] = useState(track.title);
  const [bpm, setBpm] = useState(track.bpm === null ? '' : String(track.bpm));

  const commitTitle = () => {
    const trimmed = title.trim();
    if (trimmed === '') setTitle(track.title);
    else if (trimmed !== track.title) onSave({ title: trimmed });
  };
  const commitBpm = () => {
    const value = bpm.trim() === '' ? null : Number(bpm.replace(',', '.'));
    const valid =
      value === null ||
      (Number.isFinite(value) && value >= MUSIC_BPM_RANGE.min && value <= MUSIC_BPM_RANGE.max);
    if (!valid) setBpm(track.bpm === null ? '' : String(track.bpm));
    else if (value !== track.bpm)
      onSave({ bpm: value === null ? null : Math.round(value * 10) / 10 });
  };
  const other: QuizMusicRole = track.role === 'lobby' ? 'game' : 'lobby';

  return (
    <li className={`${card} flex flex-col gap-3 ${track.enabled ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="text-sm font-semibold">Название</span>
          <input
            className={field}
            value={title}
            maxLength={QUIZ_LIMITS.trackTitleLength}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={commitTitle}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </label>
        <label className="flex w-28 flex-col gap-1">
          <span className="text-sm font-semibold">BPM</span>
          <input
            className={field}
            inputMode="decimal"
            value={bpm}
            placeholder="?"
            aria-label={`Темп трека «${track.title}», ударов в минуту`}
            onChange={(event) => setBpm(event.target.value)}
            onBlur={commitBpm}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </label>
        <label className="flex items-center gap-2 py-2 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-ultra"
            checked={track.enabled}
            onChange={(event) => onSave({ enabled: event.target.checked })}
          />
          Играет
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <audio
          src={mediaUrl(track.key)}
          controls
          preload="none"
          className="min-w-64 flex-1"
          aria-label={`Прослушать «${track.title}»`}
        />
        <button type="button" className={secondaryButton} onClick={() => onSave({ role: other })}>
          {other === 'game' ? 'Перенести в игру' : 'Перенести в лобби'}
        </button>
        <button
          type="button"
          className={dangerButton}
          onClick={onRemove}
          aria-label={`Удалить трек «${track.title}»`}
        >
          Удалить
        </button>
      </div>
    </li>
  );
}
