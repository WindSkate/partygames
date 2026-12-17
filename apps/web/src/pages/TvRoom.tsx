import { Link, Navigate, useParams } from 'react-router';
import { errorMessage } from '../lib/errors.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { useWakeLock } from '../lib/wakeLock.ts';
import { useRoomSession } from '../room/useRoomSession.ts';
import { ScaledStage } from '../tv/ScaledStage.tsx';
import { SoundControls, SoundUnlockPrompt } from '../tv/SoundControls.tsx';
import { TvGame } from '../tv/TvGame.tsx';
import { TvLobby } from '../tv/TvLobby.tsx';
import { useGameMusic } from '../tv/useGameMusic.ts';
import { useRoomSounds } from '../tv/useRoomSounds.ts';

export function TvRoom() {
  const code = useParams().code?.toUpperCase() ?? '';
  const { room, view, error, connected, closed } = useRoomSession('screen', code);
  const action = useAction();
  useGameMusic(closed ? null : room);
  useRoomSounds(closed ? null : room);
  // A laptop or TV browser must not dim or sleep in the middle of a game.
  useWakeLock(room !== null && !closed);

  const start = () => void action.run(() => request('room:start', {}));
  const backToLobby = () => void action.run(() => request('room:backToLobby', {}));

  if (closed) return <Navigate to="/" replace />;

  let content;
  if (error && !room) {
    content = (
      <div className="flex h-full flex-col items-start justify-center gap-10 px-[96px]">
        <h1 className="font-display text-[88px] font-extrabold text-butter">
          Комната {code} недоступна
        </h1>
        <p className="text-[40px]">{errorMessage(error)}</p>
        <Link
          to="/"
          className="rounded-full border-[6px] border-ink bg-butter px-12 py-5 font-display text-[36px] font-bold text-ink focus-visible:ring-[10px] focus-visible:ring-radish focus-visible:outline-none"
        >
          Выбрать игру
        </Link>
      </div>
    );
  } else if (!room) {
    content = <p className="p-[96px] text-[40px] text-chalk/80">Подключаемся к комнате…</p>;
  } else if (room.status === 'lobby') {
    content = (
      <div key="lobby" className="h-full motion-safe:animate-enter">
        <TvLobby room={room} onStart={start} busy={action.busy} error={action.error} />
      </div>
    );
  } else {
    content = (
      <TvGame
        key="game"
        room={room}
        view={view}
        onBackToLobby={backToLobby}
        onPlayAgain={start}
        busy={action.busy}
      />
    );
  }

  return (
    <ScaledStage controls={(buttonClass) => <SoundControls buttonClass={buttonClass} />}>
      {content}
      <SoundUnlockPrompt />
      {room && !connected && (
        <div className="absolute inset-x-0 top-0 bg-radish py-3 text-center text-[28px] font-semibold text-ink">
          Нет связи с сервером, переподключаемся…
        </div>
      )}
    </ScaledStage>
  );
}
