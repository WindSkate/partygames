import { useId, useRef, useState } from 'react';
import { MEDIA_MAX_BYTES, MEDIA_TYPES, mediaUrl, type MediaKind } from '@freepotato/protocol';
import { adminErrorMessage, uploadMedia } from './api.ts';
import { secondaryButton } from './ui.ts';

const accept = (kind: MediaKind) =>
  Object.entries(MEDIA_TYPES)
    .filter(([, type]) => type.kind === kind)
    .flatMap(([contentType, type]) => [contentType, `.${type.extension}`])
    .join(',');

const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

const text = {
  image: {
    label: 'Картинка',
    hint: `JPG, PNG, WebP или GIF до ${megabytes(MEDIA_MAX_BYTES.image)} МБ. Показывается на экране рядом с вопросом.`,
    upload: 'Загрузить картинку',
  },
  audio: {
    label: 'Звук',
    hint: `MP3, OGG, WAV или M4A до ${megabytes(MEDIA_MAX_BYTES.audio)} МБ. Играет на экране, пока идёт вопрос.`,
    upload: 'Загрузить звук',
  },
} as const;

/** Upload, preview and removal of one media file of a question. */
export function MediaField({
  kind,
  value,
  questionNumber,
  onChange,
}: {
  kind: MediaKind;
  value: string | null;
  questionNumber: number;
  onChange: (key: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const copy = text[kind];

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const media = await uploadMedia(file, kind);
      onChange(media.key);
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border-2 border-dashed border-ink/20 p-3">
      <span className="text-sm font-semibold">{copy.label}</span>
      {value &&
        (kind === 'image' ? (
          <img
            src={mediaUrl(value)}
            alt={`Картинка вопроса ${questionNumber}`}
            className="max-h-40 self-start rounded-lg border-2 border-ink/15 object-contain"
          />
        ) : (
          <audio
            src={mediaUrl(value)}
            controls
            preload="none"
            className="w-full"
            aria-label={`Звук вопроса ${questionNumber}`}
          />
        ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          aria-describedby={hintId}
          onClick={() => input.current?.click()}
        >
          {busy ? 'Загружаем…' : value ? 'Заменить' : copy.upload}
        </button>
        {value && (
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={() => onChange(null)}
          >
            Убрать
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={accept(kind)}
        className="hidden"
        aria-label={`${copy.label} для вопроса ${questionNumber}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm font-semibold text-radish">
          {error}
        </p>
      ) : (
        <p id={hintId} className="text-xs text-ink/60">
          {copy.hint}
        </p>
      )}
    </div>
  );
}
