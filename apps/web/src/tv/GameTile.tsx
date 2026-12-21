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
  // A clipping with a headline being laid out from word tiles.
  'potato-news': (
    <div
      className="flex h-[148px] flex-col justify-center gap-3 rounded-2xl border-[5px] border-ink bg-chalk px-6"
      aria-hidden="true"
    >
      <div className="h-[10px] w-[38%] rounded-full bg-radish" />
      <div className="flex gap-3">
        {['w-[30%]', 'w-[18%]', 'w-[36%]'].map((width, index) => (
          <div
            key={width}
            className={`h-[44px] ${width} rounded-xl border-[4px] border-ink ${index === 1 ? 'bg-chalk' : 'bg-butter'}`}
          />
        ))}
      </div>
    </div>
  ),
};

function playersLabel(min: number, max: number): string {
  return min === max ? `${max} игроков` : `от ${min} до ${max} игроков`;
}

/**
 * One big focus target per game, so it works with a mouse and a TV remote alike.
 * The whole tile creates the lobby; no separate button.
 */
export function GameTile({ game, onSelect }: { game: GameManifest; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-[660px] shrink-0 flex-col gap-8 rounded-[40px] border-[6px] border-ink bg-butter p-10 text-left text-ink shadow-[0_16px_0_var(--color-ink)] transition-transform duration-150 outline-none hover:-translate-y-2 focus-visible:-translate-y-2 focus-visible:ring-[10px] focus-visible:ring-radish active:translate-y-1 active:shadow-[0_6px_0_var(--color-ink)]"
    >
      {gameArt[game.id]}
      <div className="flex flex-col gap-3">
        {/* Sized so the longest title («Потато ньюз») stays on one line. */}
        <h2 className="font-display text-[66px] leading-none font-extrabold">{game.title}</h2>
        <p className="text-[34px] leading-snug font-medium">{game.description}</p>
      </div>
      <p className="text-[28px] font-medium text-ink/70">
        {playersLabel(game.minPlayers, game.maxPlayers)}
      </p>
    </button>
  );
}
