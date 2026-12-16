import type { GameManifest } from '@freepotato/protocol';
import type { ReactNode } from 'react';

/** Small preview of how each game looks, keyed by game id. */
const gameArt: Record<string, ReactNode> = {
  // Four same-coloured answers, one picked in the accent colour: the quiz in a nutshell.
  quiz: (
    <div className="grid grid-cols-2 gap-4" aria-hidden="true">
      {[false, true, false, false].map((picked, index) => (
        <div
          key={index}
          className={`h-[64px] rounded-2xl border-[5px] border-ink ${picked ? 'bg-radish' : 'bg-chalk'}`}
        />
      ))}
    </div>
  ),
};

function playersLabel(min: number, max: number): string {
  return min === max ? `${max} игроков` : `от ${min} до ${max} игроков`;
}

/**
 * One big focus target per game, so it works with a mouse and a TV remote alike.
 * Creating the lobby is wired up in stage 1.
 */
export function GameTile({ game, onSelect }: { game: GameManifest; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-[680px] flex-col gap-8 rounded-[40px] border-[6px] border-ink bg-butter p-10 text-left text-ink shadow-[0_16px_0_var(--color-ink)] transition-transform duration-150 outline-none hover:-translate-y-2 focus-visible:-translate-y-2 focus-visible:ring-[10px] focus-visible:ring-radish active:translate-y-1 active:shadow-[0_6px_0_var(--color-ink)]"
    >
      {gameArt[game.id]}
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-[88px] leading-none font-extrabold">{game.title}</h2>
        <p className="text-[32px] leading-snug">{game.description}</p>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[28px] font-medium">
          {playersLabel(game.minPlayers, game.maxPlayers)}
        </span>
        <span className="rounded-full bg-ink px-9 py-4 text-[30px] font-semibold text-butter">
          Создать лобби
        </span>
      </div>
    </button>
  );
}
