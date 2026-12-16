import { QuizScreenViewSchema } from '@freepotato/protocol';
import { playerColor } from '../../ui/playerColors.ts';
import type { GameScreenProps } from '../registry.ts';

/** Stage 1 placeholder: tap race. Replaced by the quiz screen in stage 2. */
export default function QuizScreen({ view }: GameScreenProps) {
  const parsed = QuizScreenViewSchema.safeParse(view);
  if (!parsed.success) {
    return <p className="px-[72px] text-[40px] text-chalk/80">Игра загружается…</p>;
  }
  const { players, target, winnerId } = parsed.data;
  const winner = players.find((player) => player.id === winnerId);

  return (
    <div className="flex h-full flex-col px-[72px] pb-[72px]">
      <h1 className="font-display text-[96px] leading-none font-extrabold text-butter">
        {winner ? `Победа: ${winner.name}!` : 'Гонка тапов'}
      </h1>
      <p className="mt-6 text-[36px] text-chalk/85">
        Разминка перед квизом: жмите кнопку на телефоне. Кто первым наберёт {target}, тот и победил.
      </p>
      <ul className="mt-12 flex flex-col gap-6">
        {players.map((player) => (
          <li key={player.id} className="flex items-center gap-8">
            <span className="w-[320px] truncate font-display text-[40px] font-bold">
              {player.name}
            </span>
            <div className="h-[64px] flex-1 overflow-hidden rounded-full border-[5px] border-ink bg-ink/40">
              <div
                className="h-full rounded-full transition-[width] duration-150"
                style={{
                  width: `${(player.taps / target) * 100}%`,
                  backgroundColor: playerColor(player.colorIndex),
                }}
              />
            </div>
            <span className="w-[120px] text-right font-display text-[40px] font-bold tabular-nums">
              {player.taps}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
