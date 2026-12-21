import { ConfirmDialog } from './ConfirmDialog.tsx';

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
  /** What else leaving now means for the player, if anything. */
  consequence: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title={`Выйти из комнаты ${code}?`}
      text={`Вернуться можно по коду комнаты.${consequence ? ` ${consequence}` : ''}`}
      confirmLabel="Выйти"
      cancelLabel="Остаться"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
