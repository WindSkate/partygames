import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { RoomView } from '@freepotato/protocol';
import { session } from '../lib/session.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';

const focusRing = 'outline-none focus-visible:ring-[10px] focus-visible:ring-radish';

/**
 * Closes the room and returns the screen to the main menu. With players inside
 * it asks first, because closing disconnects them.
 */
export function CloseRoomButton({ room, className = '' }: { room: RoomView; className?: string }) {
  const [confirming, setConfirming] = useState(false);
  const navigate = useNavigate();
  const action = useAction();

  const close = async () => {
    const result = await action.run(() => request('room:close', {}));
    if (result.ok) {
      session.setHostToken(room.code, null);
      void navigate('/', { replace: true });
    }
  };

  const onClick = () => {
    if (room.players.length === 0) void close();
    else setConfirming(true);
  };

  return (
    <>
      <button
        type="button"
        aria-label="Закрыть комнату"
        title="Закрыть комнату"
        className={`flex size-[88px] shrink-0 items-center justify-center rounded-full border-[5px] border-ink bg-chalk text-ink transition-transform duration-150 hover:scale-105 disabled:opacity-50 ${focusRing} ${className}`}
        onClick={onClick}
        disabled={action.busy}
      >
        <svg viewBox="0 0 24 24" className="size-[40px]" aria-hidden="true">
          <path
            d="M5 5l14 14M19 5L5 19"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {confirming && (
        <ConfirmClose
          room={room}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void close()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}

function ConfirmClose({
  room,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  room: RoomView;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Focus the safe choice first: a stray press of OK on a TV remote must not close the room.
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Backspace') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const button = `rounded-full border-[6px] border-ink px-12 py-5 font-display text-[36px] font-bold whitespace-nowrap text-ink disabled:opacity-50 ${focusRing}`;

  return (
    // `fixed` inside the scaled stage covers the stage itself, not the browser window.
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-ink/70">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-room-title"
        className="flex w-[1120px] flex-col gap-8 rounded-[40px] border-[6px] border-ink bg-chalk p-[64px] text-ink shadow-[0_16px_0_var(--color-ink)]"
      >
        <h2
          id="close-room-title"
          className="font-display text-[60px] leading-tight font-extrabold whitespace-nowrap"
        >
          Закрыть комнату {room.code}?
        </h2>
        <p className="text-[36px] leading-snug">
          Игроки будут отключены, а игра, если она идёт, прервётся.
        </p>
        {error && <p className="text-[32px] font-semibold text-radish">{error}</p>}
        <div className="mt-4 flex gap-8">
          <button
            ref={cancelRef}
            type="button"
            className={`${button} bg-butter`}
            onClick={onCancel}
          >
            Остаться
          </button>
          <button
            type="button"
            className={`${button} bg-radish`}
            onClick={onConfirm}
            disabled={busy}
          >
            Закрыть комнату
          </button>
        </div>
      </div>
    </div>
  );
}
