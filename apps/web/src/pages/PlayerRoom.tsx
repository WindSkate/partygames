import { Suspense, useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { gameModules } from '../games/registry.ts';
import { errorMessage } from '../lib/errors.ts';
import { session } from '../lib/session.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { useWakeLock } from '../lib/wakeLock.ts';
import { ConfirmLeave } from '../player/ConfirmLeave.tsx';
import { PlayerLobby } from '../player/PlayerLobby.tsx';
import { useRoomSession } from '../room/useRoomSession.ts';
import { primaryButton, secondaryButton } from '../ui/buttons.ts';
import { playerColor } from '../ui/playerColors.ts';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

export function PlayerRoom() {
  const code = useParams().code?.toUpperCase() ?? '';
  const { room, view, playerId, connected, error, closed, kicked } = useRoomSession('player', code);
  const navigate = useNavigate();
  const action = useAction();
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const cancelLeave = useCallback(() => setConfirmingLeave(false), []);
  // Players look at the TV, not at the phone: keep the phone awake while in a room.
  useWakeLock(room !== null && !closed && !kicked);

  const sendInput = useCallback((payload: unknown) => {
    void request('game:input', { payload });
  }, []);

  const leave = async () => {
    const result = await action.run(() => request('player:leave', {}));
    if (result.ok) {
      session.setLeftToken(code, session.getPlayerToken(code));
      session.setPlayerToken(code, null);
      // Keep the code filled in: a player who left by mistake is one tap away from coming back.
      void navigate(`/join?code=${code}`, { replace: true });
    }
  };

  const me = room?.players.find((player) => player.id === playerId);

  if (closed) {
    return (
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-6">
        <h1 className="font-display text-3xl font-bold text-butter">Комната закрыта</h1>
        <p className="text-lg">Экран завершил комнату {code}.</p>
        <Link to="/join" className={`${primaryButton} text-center`}>
          Подключиться к другой
        </Link>
      </main>
    );
  }

  if (kicked) {
    return (
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-6">
        <h1 className="font-display text-3xl font-bold text-butter">Вас удалили из комнаты</h1>
        <p className="text-lg">Капитан удалил вас из комнаты {code}.</p>
        <Link to={`/join?code=${code}`} className={`${primaryButton} text-center`}>
          Войти заново
        </Link>
      </main>
    );
  }

  if (error && !room) {
    return (
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-6">
        <h1 className="font-display text-3xl font-bold text-butter">Комната {code}</h1>
        <p className="text-lg">{errorMessage(error)}</p>
        <Link to={`/join?code=${code}`} className={`${primaryButton} text-center`}>
          Войти заново
        </Link>
      </main>
    );
  }

  if (!room || !playerId || !me) {
    return (
      <main
        className="flex min-h-full flex-col items-center justify-center gap-5 px-6"
        role="status"
      >
        <Potato className="w-28 motion-safe:animate-bounce" />
        <p className="text-lg text-chalk/85">Подключаемся к комнате {code}…</p>
      </main>
    );
  }

  const game = gameModules[room.gameId];
  const isCaptain = room.captainId === playerId;
  const leaveConsequence =
    isCaptain && room.players.length > 1 ? 'Роль капитана перейдёт другому игроку.' : null;

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col gap-6 px-6 pt-6 pb-4">
      {!connected && (
        // Sticky, so it stays in sight wherever the page is scrolled.
        <div
          role="status"
          className="sticky top-0 z-10 -mx-6 -mt-6 bg-radish px-4 py-2 text-center font-semibold text-ink"
        >
          Нет связи, переподключаемся…
        </div>
      )}
      <header className="flex items-center gap-3">
        {room.status === 'lobby' ? (
          <Wordmark className="text-base text-chalk" />
        ) : (
          // During a game the player's own name matters more than the logo, and a row is saved.
          <span className="flex min-w-0 items-center gap-2 font-semibold">
            <span
              className="size-4 shrink-0 rounded-full border-2 border-ink"
              style={{ backgroundColor: playerColor(me.colorIndex) }}
            />
            <span className="sr-only">Вы играете как </span>
            <span className="truncate">{me.name}</span>
          </span>
        )}
        <span className="ml-auto font-display text-base font-bold whitespace-nowrap">
          {/* Most phones show only the code, so the header fits. */}
          <span className="max-[439px]:sr-only">Комната </span>
          <span className="text-butter">{room.code}</span>
        </span>
        <button
          type="button"
          className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-chalk/85 outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50"
          aria-label="Выйти из комнаты"
          title="Выйти из комнаты"
          onClick={() => setConfirmingLeave(true)}
          disabled={action.busy}
        >
          <ExitIcon />
        </button>
      </header>

      {room.status === 'lobby' ? (
        <PlayerLobby room={room} playerId={playerId} />
      ) : (
        <section className="flex flex-col gap-6">
          {game ? (
            <Suspense fallback={null}>
              <game.Player room={room} view={view} playerId={playerId} sendInput={sendInput} />
            </Suspense>
          ) : (
            <p>Эта игра пока не поддерживается на телефоне.</p>
          )}
          {room.status === 'finished' &&
            (isCaptain ? (
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className={primaryButton}
                  disabled={action.busy}
                  onClick={() => void action.run(() => request('room:start', {}))}
                >
                  Играть ещё
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={action.busy}
                  onClick={() => void action.run(() => request('room:backToLobby', {}))}
                >
                  В лобби
                </button>
              </div>
            ) : (
              <p className="text-center text-chalk/85">Капитан решает, что дальше.</p>
            ))}
        </section>
      )}

      {action.error && (
        <p role="alert" className="font-semibold text-radish">
          {action.error}
        </p>
      )}

      {confirmingLeave && (
        <ConfirmLeave
          code={room.code}
          consequence={leaveConsequence}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void leave()}
          onCancel={cancelLeave}
        />
      )}
    </main>
  );
}

/** A door with an arrow out of it. */
function ExitIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
      <path
        d="M10 4H5v16h5M10 12h10M16 8l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
