import { useEffect, useId, useRef } from 'react';
import { primaryButton } from '../ui/buttons.ts';

/**
 * Bottom sheet that asks to confirm a step that is hard to undo. The safe
 * choice comes first and has focus, so a stray tap on the phone does nothing.
 */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();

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
        aria-labelledby={titleId}
        aria-describedby={textId}
        className="flex w-full max-w-md flex-col gap-4 rounded-[28px] border-4 border-ink bg-chalk p-6 text-ink shadow-[0_8px_0_var(--color-ink)]"
      >
        <h2 id={titleId} className="font-display text-2xl leading-tight font-extrabold">
          {title}
        </h2>
        <p id={textId} className="text-lg leading-snug">
          {text}
        </p>
        {error && (
          <p role="alert" className="font-semibold text-radish">
            {error}
          </p>
        )}
        <div className="mt-2 flex flex-col gap-3">
          <button ref={cancelRef} type="button" className={primaryButton} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className="rounded-full border-4 border-ink bg-radish py-3 font-display text-lg font-bold text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink disabled:opacity-50"
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
