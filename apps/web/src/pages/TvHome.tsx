import type { GameManifest, HealthResponse } from '@freepotato/protocol';
import { usePolling } from '../lib/usePolling.ts';
import { ScaledStage } from '../tv/ScaledStage.tsx';

const POLL_INTERVAL_MS = 5000;

/** Shared screen (TV/PC). Stage 0: shows service health and the registered games. */
export function TvHome() {
  const health = usePolling<HealthResponse>('/api/health', POLL_INTERVAL_MS);
  const games = usePolling<GameManifest[]>('/api/games', POLL_INTERVAL_MS);

  return (
    <ScaledStage>
      <div className="flex h-full flex-col items-center justify-center gap-16 bg-gradient-to-b from-night to-[#3a2160] p-24">
        <h1 className="text-[160px] leading-none font-black tracking-tight text-potato">
          freepotato
        </h1>
        <p className="text-5xl text-white/80">Игры для компании на большом экране</p>

        <div className="grid w-full max-w-[1400px] grid-cols-2 gap-12">
          <section className="rounded-3xl bg-white/10 p-10">
            <h2 className="mb-6 text-4xl font-bold">Сервисы</h2>
            {health.error || !health.data ? (
              <p className="text-3xl text-red-300">core недоступен</p>
            ) : (
              <ul className="space-y-3 text-3xl">
                {Object.entries(health.data.dependencies).map(([name, status]) => (
                  <li key={name} className="flex justify-between">
                    <span>{name}</span>
                    <span className={status === 'ok' ? 'text-green-300' : 'text-red-300'}>
                      {status === 'ok' ? 'работает' : 'ошибка'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl bg-white/10 p-10">
            <h2 className="mb-6 text-4xl font-bold">Игры</h2>
            {games.data && games.data.length > 0 ? (
              <ul className="space-y-4">
                {games.data.map((game) => (
                  <li key={game.id}>
                    <div className="text-3xl font-semibold">{game.title}</div>
                    <div className="text-2xl text-white/70">
                      {game.description} · {game.minPlayers}–{game.maxPlayers} игроков
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-3xl text-white/60">Нет доступных игр</p>
            )}
          </section>
        </div>

        <p className="text-2xl text-white/50">
          Масштаб экрана: клавиши + / − / 0 или панель в углу
        </p>
      </div>
    </ScaledStage>
  );
}
