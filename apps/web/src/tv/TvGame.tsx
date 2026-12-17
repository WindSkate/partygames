import { Suspense } from 'react';
import type { RoomView } from '@freepotato/protocol';
import { gameModules } from '../games/registry.ts';
import { CloseRoomButton } from './CloseRoomButton.tsx';

/** A running or finished game on the screen, with platform controls on top. */
export function TvGame({
  room,
  view,
  onBackToLobby,
  onPlayAgain,
  busy,
}: {
  room: RoomView;
  view: unknown;
  onBackToLobby: () => void;
  onPlayAgain: () => void;
  busy: boolean;
}) {
  const game = gameModules[room.gameId];
  const buttonClass =
    'rounded-full border-[5px] border-ink px-9 py-4 font-display text-[28px] font-bold outline-none focus-visible:ring-[8px] focus-visible:ring-radish disabled:opacity-50';

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[128px] shrink-0 items-center gap-8 px-[72px]">
        <span className="font-display text-[36px] font-bold text-chalk">
          Комната <span className="text-butter">{room.code}</span>
        </span>
        <div className="ml-auto flex gap-5">
          {room.status === 'finished' && (
            <button
              type="button"
              className={`${buttonClass} bg-butter text-ink`}
              onClick={onPlayAgain}
              disabled={busy}
            >
              Играть ещё
            </button>
          )}
          <button
            type="button"
            className={`${buttonClass} bg-chalk text-ink`}
            onClick={onBackToLobby}
            disabled={busy}
          >
            В лобби
          </button>
          <CloseRoomButton room={room} className="size-[76px]" />
        </div>
      </header>
      <main className="min-h-0 flex-1">
        {game ? (
          <Suspense fallback={null}>
            <game.Screen room={room} view={view} />
          </Suspense>
        ) : (
          <p className="p-[72px] text-[40px]">Эта игра не поддерживается экраном.</p>
        )}
      </main>
    </div>
  );
}
