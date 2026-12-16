import { QuizPlayerViewSchema } from '@freepotato/protocol';
import type { GamePlayerProps } from '../registry.ts';

/** Stage 1 placeholder: tap race. Replaced by the quiz controls in stage 2. */
export default function QuizPlayer({ view, sendInput }: GamePlayerProps) {
  const parsed = QuizPlayerViewSchema.safeParse(view);
  if (!parsed.success) return <p className="text-center text-chalk/80">Игра загружается…</p>;
  const { taps, target, finished, won } = parsed.data;

  if (finished) {
    return (
      <p className="text-center font-display text-3xl font-bold text-butter">
        {won ? 'Вы победили!' : 'Игра окончена'}
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6">
      <button
        type="button"
        onClick={() => sendInput({ type: 'tap' })}
        className="size-60 touch-manipulation rounded-full border-[6px] border-ink bg-butter font-display text-4xl font-extrabold text-ink shadow-[0_10px_0_var(--color-ink)] select-none active:translate-y-2 active:shadow-[0_2px_0_var(--color-ink)]"
      >
        Жми!
      </button>
      <p className="font-display text-2xl font-bold tabular-nums">
        {taps} из {target}
      </p>
    </div>
  );
}
