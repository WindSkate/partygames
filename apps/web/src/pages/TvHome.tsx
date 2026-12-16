import type { GameManifest } from '@freepotato/protocol';
import { usePolling } from '../lib/usePolling.ts';
import { GameTile } from '../tv/GameTile.tsx';
import { ScaledStage } from '../tv/ScaledStage.tsx';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

const GAMES_POLL_INTERVAL_MS = 10_000;

/** Shared screen (TV/PC): pick a game to start a lobby. */
export function TvHome() {
  const games = usePolling<GameManifest[]>('/api/games', GAMES_POLL_INTERVAL_MS);

  return (
    <ScaledStage>
      <div className="relative h-full overflow-hidden bg-ultra px-[96px] pt-[72px]">
        <Potato className="absolute right-[-170px] bottom-[-230px] w-[940px] -rotate-8 motion-safe:animate-rise" />

        <div className="relative flex flex-col">
          <Wordmark className="text-[44px] text-chalk" />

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
                  <GameTile
                    key={game.id}
                    game={game}
                    onSelect={() => {
                      // Lobby creation arrives in stage 1.
                    }}
                  />
                ))}
                {games.data && (
                  <div className="flex w-[480px] items-center rounded-[40px] border-[6px] border-dashed border-chalk/45 p-10 text-[32px] leading-snug text-chalk/75">
                    Новые игры появятся здесь
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </ScaledStage>
  );
}
