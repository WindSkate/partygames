import type { NewsHeadline, PlayerPublic } from '@freepotato/protocol';
import { playerColor } from '../../ui/playerColors.ts';

const STICKY = new Set([',', '!', '?', ':', '…']);

/**
 * A printed headline: the lead-in, then the words. With `players`, every word
 * that has a source is tinted in its writer's colour (the round result).
 */
export function HeadlineText({
  headline,
  players,
  className = '',
}: {
  headline: NewsHeadline;
  players?: PlayerPublic[];
  className?: string;
}) {
  const colors = new Map(players?.map((player) => [player.id, playerColor(player.colorIndex)]));
  return (
    <span className={`uppercase ${className}`}>
      {headline.leadIn && <span className="opacity-70">{headline.leadIn}</span>}
      {headline.words.map((word, index) => {
        const color = word.sourceId ? colors.get(word.sourceId) : undefined;
        const space = STICKY.has(word.text) || (index === 0 && !headline.leadIn) ? '' : ' ';
        return (
          <span key={index}>
            {space}
            <span
              className={
                color ? 'rounded-[0.2em] px-[0.12em] text-ink box-decoration-clone' : undefined
              }
              style={color ? { backgroundColor: color } : undefined}
            >
              {word.text}
            </span>
          </span>
        );
      })}
    </span>
  );
}
