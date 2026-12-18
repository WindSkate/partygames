import { useEffect, useRef } from 'react';
import { primaryButton } from '../ui/buttons.ts';

/**
 * Asks a player to confirm leaving the room: a stray tap on the phone must not
 * drop them out of the game.
 */
export function ConfirmLeave({
  code,
  consequence,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  code: string;
  /** What the player loses by leaving now, if anything beyond their seat. */
  consequence: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Focus the safe choice first, and let Escape back out.
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-20 flex items-end justify-center bg-ink/70 p-4 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-room-title"
        aria-describedby="leave-room-text"
        className="flex w-full max-w-md flex-col gap-4 rounded-[28px] border-4 border-ink bg-chalk p-6 text-ink shadow-[0_8px_0_var(--color-ink)]"
      >
        <h2 id="leave-room-title" className="font-display text-2xl leading-tight font-extrabold">
          Выйти из комнаты {code}?
        </h2>
        <p id="leave-room-text" className="text-lg leading-snug">
          {consequence ? `${consequence} ` : ''}Вернуться можно по коду комнаты.
        </p>
        {error && (
          <p role="alert" className="font-semibold text-radish">
            {error}
          </p>
        )}
        <div className="mt-2 flex flex-col gap-3">
          <button ref={cancelRef} type="button" className={primaryButton} onClick={onCancel}>
            Остаться
          </button>
          <button
            type="button"
            className="rounded-full border-4 border-ink bg-radish py-3 font-display text-lg font-bold text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink disabled:opacity-50"
            onClick={onConfirm}
            disabled={busy}
          >
            Выйти
          </button>
        </div>
      </div>
    </div>
  );
}
