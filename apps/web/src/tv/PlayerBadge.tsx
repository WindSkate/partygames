import type { PlayerPublic } from '@freepotato/protocol';
import { playerColor } from '../ui/playerColors.ts';

/**
 * A player's tile in the screen lobby. Tiles sit in a fixed 3-column grid so a
 * full room fits (`compact` tiles for its fourth row); the captain gets a crown, players who dropped are dimmed.
 */
export function PlayerBadge({
  player,
  captain,
  compact,
}: {
  player: PlayerPublic;
  captain: boolean;
  compact: boolean;
}) {
  return (
    <li
      className={`flex ${compact ? 'h-[60px]' : 'h-[72px]'} min-w-0 items-center gap-3 rounded-[22px] border-[5px] border-ink px-5 text-ink motion-safe:animate-pop ${
        player.connected ? '' : 'border-dashed opacity-55'
      }`}
      style={{ backgroundColor: playerColor(player.colorIndex) }}
    >
      {captain && <Crown />}
      <span className="min-w-0 truncate font-display text-[28px] font-bold">{player.name}</span>
      {captain && <span className="sr-only">, капитан</span>}
      {!player.connected && <span className="sr-only">, не в сети</span>}
    </li>
  );
}

function Crown() {
  return (
    <svg viewBox="0 0 24 20" className="h-[26px] w-auto shrink-0" aria-hidden="true">
      <path
        d="M2 5l5 4 5-7 5 7 5-4-2 12H4z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
