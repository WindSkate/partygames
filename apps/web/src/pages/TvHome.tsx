import type { GameManifest } from '@freepotato/protocol';
import { Link, Navigate, useNavigate } from 'react-router';
import { isPhoneScreen } from '../lib/device.ts';
import { session } from '../lib/session.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { usePolling } from '../lib/usePolling.ts';
import { GameTile } from '../tv/GameTile.tsx';
import { ScaledStage } from '../tv/ScaledStage.tsx';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

const GAMES_POLL_INTERVAL_MS = 10_000;

/** Main menu on the shared screen (TV/PC): pick a game to start a lobby. */
export function TvHome() {
  // Phones land here from a typed address; they only ever join.
  if (isPhoneScreen()) return <Navigate to="/join" replace />;
  return <MainMenu />;
}

function MainMenu() {
  const games = usePolling<GameManifest[]>('/api/games', GAMES_POLL_INTERVAL_MS);
  const navigate = useNavigate();
  const create = useAction();

  const createRoom = async (gameId: string) => {
    if (create.busy) return;
    const result = await create.run(() => request('screen:create', { gameId }));
    if (result.ok) {
      session.setHostToken(result.room.code, result.hostToken);
      void navigate(`/room/${result.room.code}`);
    }
  };

  return (
    <ScaledStage>
      <div className="relative h-full px-[96px] pt-[72px]">
        <Potato className="absolute right-[-170px] bottom-[-230px] w-[940px] -rotate-8 motion-safe:animate-rise" />

        <div className="relative flex flex-col">
          <Wordmark className="text-[44px] text-chalk" />

          <h1 className="mt-[64px] font-display text-[150px] leading-[0.95] font-extrabold tracking-[-0.02em] text-butter">
            Во что играем?
          </h1>

          {/* Two tiles and the placeholder fill the 1728 px between the margins. */}
          <div className="mt-[60px] flex items-stretch gap-10">
            {games.error && !games.data ? (
              <p className="max-w-[1000px] text-[36px] leading-snug font-medium">
                Список игр не загрузился: сервер не отвечает. Проверьте, что он запущен, — экран
                обновится сам.
              </p>
            ) : (
              <>
                {games.data?.map((game) => (
                  <GameTile key={game.id} game={game} onSelect={() => void createRoom(game.id)} />
                ))}
                {games.data && (
                  <div className="flex w-[328px] shrink-0 items-center justify-center rounded-[40px] border-[6px] border-dashed border-chalk/45 p-10 text-center">
                    <p className="text-[34px] leading-tight font-bold text-chalk/75">
                      Новые игры появятся здесь
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
          {create.error && <p className="mt-10 text-[32px] text-radish">{create.error}</p>}
        </div>

        {/* Joining is the phone's job; the screen only hints at it. */}
        <p className="absolute bottom-[52px] left-[96px] text-[28px] font-medium text-chalk/70">
          Уже есть код комнаты?{' '}
          <Link
            to="/join"
            className="rounded-lg text-chalk underline decoration-[3px] underline-offset-[8px] outline-none hover:text-butter focus-visible:ring-[6px] focus-visible:ring-radish"
          >
            Подключись к лобби
          </Link>
        </p>
      </div>
    </ScaledStage>
  );
}
