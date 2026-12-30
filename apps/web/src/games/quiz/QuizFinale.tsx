import type { QuizStanding } from '@freepotato/protocol';
import { useEffect, useState } from 'react';
import { playSound } from '../../audio/sfx.ts';
import { plural, pointsWord } from '../../lib/plural.ts';
import { useBackdrop } from '../../tv/backdrop.ts';
import { Mascot } from '../../ui/Mascot.tsx';
import { playerColor } from '../../ui/playerColors.ts';
import { PODIUM_SIZE, finaleSteps } from './finale.ts';

/** The most rows beside the podium: a full room of twelve without its first three. */
const MAX_ROWS = 9;
/** With more rows than this the big mascot has no room under them and moves to the title. */
const ROWS_OVER_MASCOT = 4;
const ROWS_HEIGHT = 740;
/** Two long names that tie need smaller type to stay on one line. */
const LONG_HEADLINE = 28;

/** The podium's columns, for the lights that turn to the winner. */
const SIDE_PX = 72;
const COLUMN_PX = 350;
const COLUMN_GAP_PX = 20;
/** Where the winner's name stands on the stage, roughly. */
const WINNER_Y = 400;

/** The podium's blocks by rank: the higher the place, the taller. */
const BLOCKS = [
  { height: 590, color: 'bg-butter' },
  { height: 450, color: 'bg-chalk' },
  { height: 310, color: 'bg-spud' },
] as const;

/** Walks through the finale's steps; returns the best rank on the screen so far. */
function useShownRank(standings: QuizStanding[]): number {
  const steps = finaleSteps(standings.map((entry) => entry.rank));
  const [done, setDone] = useState(0);
  const next = steps[done];
  const before = steps[done - 1];
  const nextRank = next?.rank;
  const wait = next ? next.atMs - (before?.atMs ?? 0) : 0;

  useEffect(() => {
    if (nextRank === undefined) return;
    const timer = setTimeout(() => {
      playSound(nextRank === 1 ? 'fanfare' : 'standings');
      setDone((count) => count + 1);
    }, wait);
    return () => clearTimeout(timer);
  }, [nextRank, wait]);

  return before?.rank ?? Infinity;
}

/** The end of the quiz: the table from the bottom, then the podium up to the winner. */
export function QuizFinale({ standings }: { standings: QuizStanding[] }) {
  const shownRank = useShownRank(standings);
  const over = shownRank === 1;
  const winners = standings.filter((entry) => entry.rank === 1);
  const headline =
    winners.length === 1
      ? `Победа: ${winners[0]?.name ?? ''}!`
      : winners.length === 2
        ? `Ничья: ${winners.map((entry) => entry.name).join(' и ')}!`
        : `Ничья: ${String(winners.length)} ${plural(winners.length, ['победитель', 'победителя', 'победителей'])}!`;

  const podium = standings.slice(0, PODIUM_SIZE);
  const rows = standings.slice(PODIUM_SIZE, PODIUM_SIZE + MAX_ROWS);
  const mascotInTitle = rows.length > ROWS_OVER_MASCOT;
  const mood = over ? 'cheer' : 'auto';
  // The winner stands second from the left, or alone.
  const winnerColumn = podium.length > 1 ? 1 : 0;
  useBackdrop(
    over ? 'lights-winner' : 'lights-bright',
    over
      ? {
          x: SIDE_PX + winnerColumn * (COLUMN_PX + COLUMN_GAP_PX) + COLUMN_PX / 2,
          y: WINNER_Y,
        }
      : undefined,
  );

  return (
    <div className="relative flex h-full flex-col overflow-hidden px-[72px] pb-[56px]">
      <div className="flex h-[112px] shrink-0 items-center gap-8">
        {mascotInTitle && (
          <Mascot mood={mood} moves="calm" className="h-[108px] w-[94px] shrink-0" />
        )}
        <h1
          key={over ? 'winner' : 'waiting'}
          className={`min-w-0 truncate font-display leading-[1.2] font-extrabold text-butter motion-safe:animate-pop ${
            over && headline.length > LONG_HEADLINE ? 'text-[56px]' : 'text-[80px]'
          }`}
        >
          {over && winners.length > 0 ? headline : 'Подводим итоги…'}
        </h1>
      </div>
      <div className="mt-6 flex min-h-0 flex-1 gap-14">
        <Podium entries={podium} shownRank={shownRank} />
        {rows.length > 0 && <Rows entries={rows} shownRank={shownRank} />}
      </div>
      {!mascotInTitle && (
        <Mascot mood={mood} className="absolute right-[72px] bottom-[32px] w-[330px]" />
      )}
    </div>
  );
}

/** Second, first and third from left to right, as on a real one. */
function Podium({ entries, shownRank }: { entries: QuizStanding[]; shownRank: number }) {
  const [first, second, third] = entries;
  const columns = [second, first, third].filter((entry) => entry !== undefined);
  return (
    <ol className="flex h-full shrink-0 items-end" style={{ gap: COLUMN_GAP_PX }}>
      {columns.map((entry) => (
        // The column keeps its place from the start, so nothing shifts as others come up.
        <li
          key={entry.playerId}
          className="flex h-full items-end overflow-hidden"
          style={{ width: COLUMN_PX }}
        >
          {entry.rank >= shownRank && <Place entry={entry} />}
        </li>
      ))}
    </ol>
  );
}

function Place({ entry }: { entry: QuizStanding }) {
  const block = BLOCKS[Math.min(entry.rank, BLOCKS.length) - 1] ?? BLOCKS[2];
  return (
    <div className="flex w-full flex-col items-center gap-4 motion-safe:animate-podium">
      <div
        className="max-w-full rounded-[24px] border-[6px] border-ink px-6 py-2 text-center text-ink"
        style={{ backgroundColor: playerColor(entry.colorIndex) }}
      >
        <span
          className={`line-clamp-2 font-display leading-[1.2] font-extrabold wrap-break-word ${
            entry.name.length > 8 ? 'text-[32px]' : 'text-[44px]'
          }`}
        >
          {entry.name}
        </span>
        {entry.left && <span className="block text-[26px] font-medium">не в комнате</span>}
      </div>
      <div
        className={`flex w-full flex-col items-center rounded-[32px] border-[6px] border-ink pt-5 text-ink ${block.color}`}
        style={{ height: block.height }}
      >
        <span className="font-display text-[88px] leading-none font-extrabold tabular-nums">
          {entry.rank}
        </span>
        <span className="mt-3 font-display text-[44px] leading-tight font-bold tabular-nums">
          {entry.score}
        </span>
        <span className="text-[30px] leading-tight font-medium">{pointsWord(entry.score)}</span>
        <span className="mt-1 text-[28px] leading-tight font-medium">верных: {entry.correct}</span>
      </div>
    </div>
  );
}

/** Everyone off the podium, all at once: the wait is for the podium. */
function Rows({ entries, shownRank }: { entries: QuizStanding[]; shownRank: number }) {
  const gap = 10;
  const height = Math.min(80, Math.floor((ROWS_HEIGHT + gap) / entries.length) - gap);
  return (
    <ol className="flex min-w-0 flex-1 flex-col" style={{ gap }}>
      {entries
        .filter((entry) => entry.rank >= shownRank)
        .map((entry, index) => (
          <li
            key={entry.playerId}
            className={`flex shrink-0 items-center gap-5 rounded-[24px] bg-ink/35 px-6 font-display font-bold motion-safe:animate-slide ${
              entry.left ? 'opacity-60' : ''
            }`}
            style={{ height, animationDelay: `${String(index * 70)}ms` }}
          >
            <span className="w-[56px] text-[34px] tabular-nums">{entry.rank}</span>
            <span
              className="size-[28px] shrink-0 rounded-full border-[3px] border-ink"
              style={{ backgroundColor: playerColor(entry.colorIndex) }}
            />
            <span className="min-w-0 flex-1 truncate text-[32px]">{entry.name}</span>
            <span className="text-[36px] tabular-nums">{entry.score}</span>
          </li>
        ))}
    </ol>
  );
}
