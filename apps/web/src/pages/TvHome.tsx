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
      <div className="relative h-full overflow-hidden px-[96px] pt-[72px]">
        <Potato className="absolute right-[-170px] bottom-[-230px] w-[940px] -rotate-8 motion-safe:animate-rise" />

        <div className="relative flex flex-col">
          <div className="flex items-center justify-between">
            <Wordmark className="text-[44px] text-chalk" />
            <Link
              to="/join"
              className="rounded-full border-[5px] border-ink bg-chalk px-10 py-4 font-display text-[30px] font-bold text-ink outline-none hover:bg-white focus-visible:ring-[10px] focus-visible:ring-radish"
            >
              Подключиться к лобби
            </Link>
          </div>

          <h1 className="mt-[64px] font-display text-[150px] leading-[0.95] font-extrabold tracking-[-0.02em] text-butter">
            Во что играем?
          </h1>

          <div className="mt-[60px] flex items-stretch gap-12">
            {games.error && !games.data ? (
              <p className="max-w-[900px] text-[36px] leading-snug">
                Список игр не загрузился: сервер не отвечает. Проверьте, что он запущен, — экран
                обновится сам.
              </p>
            ) : (
              <>
                {games.data?.map((game) => (
                  <GameTile key={game.id} game={game} onSelect={() => void createRoom(game.id)} />
                ))}
                {games.data && (
                  <div className="flex w-[480px] items-center rounded-[40px] border-[6px] border-dashed border-chalk/45 p-10 text-[32px] leading-snug text-chalk/75">
                    Новые игры появятся здесь
                  </div>
                )}
              </>
            )}
          </div>
          {create.error && <p className="mt-10 text-[32px] text-radish">{create.error}</p>}
        </div>
      </div>
    </ScaledStage>
  );
}
