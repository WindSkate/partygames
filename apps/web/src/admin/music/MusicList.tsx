import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  MUSIC_BPM_RANGE,
  MUSIC_TRACK_TITLE_MAX_LENGTH,
  mediaUrl,
  type AdminTrack,
  type GameMusicSwitch,
  type MusicRole,
} from '@freepotato/protocol';
import { detectBpm } from '../../audio/bpm.ts';
import {
  adminErrorMessage,
  createTrack,
  deleteTrack,
  getMusic,
  setGameMusic,
  updateTrack,
  uploadMedia,
} from '../api.ts';
import { card, dangerButton, field, secondaryButton } from '../ui.ts';

const audioAccept = Object.entries(MEDIA_TYPES)
  .filter(([, type]) => type.kind === 'audio')
  .flatMap(([contentType, type]) => [contentType, `.${type.extension}`])
  .join(',');

const roles: { role: MusicRole; title: string; description: string }[] = [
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
      'Играет во время игры, треки перемешиваются. Когда на экране звучит что-то своё (звук вопроса, озвучка), музыка плавно затихает и потом возвращается.',
  },
];

/** "Song_name-final.mp3" → "Song name-final". */
function titleFromFile(name: string): string {
  const title = name
    .replace(/\.[^.]+$/, '')
    .replace(/_+/g, ' ')
    .trim();
  return (title || 'Без названия').slice(0, MUSIC_TRACK_TITLE_MAX_LENGTH);
}

/**
 * Background music of the screen, shared by all games: which games play it,
 * and the tracks (upload, rename, set BPM, switch on and off, delete).
 */
export function MusicList() {
  const [tracks, setTracks] = useState<AdminTrack[] | null>(null);
  const [games, setGames] = useState<GameMusicSwitch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<string[]>([]);

  const load = useCallback(() => {
    getMusic()
      .then((result) => {
        setTracks(result.tracks);
        setGames(result.games);
        setError(null);
      })
      .catch((failure: unknown) => setError(adminErrorMessage(failure)));
  }, []);
  useEffect(load, [load]);

  const replace = (track: AdminTrack) =>
    setTracks(
      (current) => current?.map((entry) => (entry.id === track.id ? track : entry)) ?? null,
    );

  const upload = async (files: File[], role: MusicRole) => {
    setError(null);
    for (const file of files) {
      setUploads((current) => [...current, file.name]);
      try {
        // Tempo detection runs in the browser while the file uploads.
        const [media, bpm] = await Promise.all([uploadMedia(file, 'audio'), detectBpm(file)]);
        const track = await createTrack({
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
    track: AdminTrack,
    changes: Partial<Pick<AdminTrack, 'title' | 'role' | 'enabled' | 'bpm'>>,
  ) => {
    setError(null);
    try {
      replace(await updateTrack(track.id, changes));
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const switchGame = async (entry: GameMusicSwitch, change: Partial<GameMusicSwitch>) => {
    setError(null);
    const next = { ...entry, ...change };
    setGames((current) => current.map((game) => (game.gameId === entry.gameId ? next : game)));
    try {
      await setGameMusic(entry.gameId, { lobby: next.lobby, game: next.game });
    } catch (failure) {
      setError(adminErrorMessage(failure));
      load();
    }
  };

  const remove = async (track: AdminTrack) => {
    if (!window.confirm(`Удалить трек «${track.title}»? Это нельзя отменить.`)) return;
    setError(null);
    try {
      await deleteTrack(track.id);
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
          Фоновая музыка общего экрана, одна на все игры. Громкость и выключение звука — на самом
          экране (панель появляется при движении мыши или нажатии кнопки пульта, M — без звука).
          Темп (BPM) определяется при загрузке, его можно поправить.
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

      {tracks && (
        <GameSwitches games={games} onSwitch={(entry, change) => void switchGame(entry, change)} />
      )}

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

/** Per game: music in its lobby and while it runs. */
function GameSwitches({
  games,
  onSwitch,
}: {
  games: GameMusicSwitch[];
  onSwitch: (entry: GameMusicSwitch, change: Partial<GameMusicSwitch>) => void;
}) {
  const headingId = useId();
  return (
    <section className="flex flex-col gap-3" aria-labelledby={headingId}>
      <div className="max-w-2xl">
        <h2 id={headingId} className="font-display text-2xl font-bold">
          Где играет
        </h2>
        <p className="mt-1 text-sm text-ink/70">
          Музыку можно выключить для отдельной игры. Новая игра играет музыку везде, пока её не
          выключат.
        </p>
      </div>
      {games.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-ink/20 p-5 text-ink/60">
          Ни одна игра сейчас не запущена.
        </p>
      ) : (
        <table className={`${card} w-full max-w-2xl border-separate border-spacing-y-2 p-3`}>
          <thead>
            <tr className="text-left text-sm text-ink/70">
              <th className="px-2 font-semibold">Игра</th>
              <th className="px-2 font-semibold">В лобби</th>
              <th className="px-2 font-semibold">Во время игры</th>
            </tr>
          </thead>
          <tbody>
            {games.map((entry) => (
              <tr key={entry.gameId}>
                <th scope="row" className="px-2 text-left font-display font-bold">
                  {entry.title}
                </th>
                {(['lobby', 'game'] as const).map((role) => (
                  <td key={role} className="px-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 accent-ultra"
                        checked={entry[role]}
                        onChange={(event) => onSwitch(entry, { [role]: event.target.checked })}
                        aria-label={`${entry.title}: музыка ${role === 'lobby' ? 'в лобби' : 'во время игры'}`}
                      />
                      {entry[role] ? 'Играет' : 'Выключена'}
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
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
  role: MusicRole;
  title: string;
  description: string;
  tracks: AdminTrack[];
  busy: boolean;
  onUpload: (files: File[]) => void;
  onSave: (track: AdminTrack, changes: Partial<AdminTrack>) => void;
  onRemove: (track: AdminTrack) => void;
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
  track: AdminTrack;
  onSave: (changes: Partial<AdminTrack>) => void;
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
  const other: MusicRole = track.role === 'lobby' ? 'game' : 'lobby';

  return (
    <li className={`${card} flex flex-col gap-3 ${track.enabled ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="text-sm font-semibold">Название</span>
          <input
            className={field}
            value={title}
            maxLength={MUSIC_TRACK_TITLE_MAX_LENGTH}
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
