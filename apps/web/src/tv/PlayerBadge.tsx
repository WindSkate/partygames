import type { PlayerPublic } from '@freepotato/protocol';
import { playerColor } from '../ui/playerColors.ts';

export function PlayerBadge({ player, captain }: { player: PlayerPublic; captain: boolean }) {
  return (
    <li
      className={`flex h-[104px] items-center gap-5 rounded-[28px] border-[5px] border-ink px-7 text-ink ${
        player.connected ? '' : 'opacity-55'
      }`}
      style={{ backgroundColor: playerColor(player.colorIndex) }}
    >
      <span className="min-w-0 flex-1 truncate font-display text-[40px] font-bold">
        {player.name}
      </span>
      {captain && (
        <span className="rounded-full bg-ink px-5 py-2 text-[24px] font-semibold text-butter">
          капитан
        </span>
      )}
      {!player.connected && <span className="text-[24px] font-medium">не в сети</span>}
    </li>
  );
}
