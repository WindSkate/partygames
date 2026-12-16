import { Link } from 'react-router';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

/** Player entry point on a phone. Joining by room code arrives in stage 1. */
export function PlayerHome() {
  return (
    <main className="relative mx-auto flex min-h-full max-w-md flex-col overflow-hidden px-6 pt-10 pb-48">
      <Wordmark className="text-2xl text-chalk" />

      <form
        className="mt-16 flex flex-col gap-6"
        onSubmit={(event) => event.preventDefault()}
        aria-describedby="room-code-hint"
      >
        <label className="flex flex-col gap-3">
          <span className="font-display text-3xl font-bold text-butter">Код комнаты</span>
          <input
            className="rounded-2xl border-4 border-ink bg-chalk px-4 py-4 text-center font-display text-4xl font-bold tracking-[0.3em] text-ink uppercase placeholder:text-ink/25 focus:ring-4 focus:ring-radish focus:outline-none"
            maxLength={4}
            placeholder="ABCD"
            autoComplete="off"
            autoCapitalize="characters"
            disabled
          />
        </label>
        <p id="room-code-hint" className="text-lg text-chalk/80">
          Четыре буквы с экрана телевизора. Вход по коду заработает в следующем обновлении.
        </p>
        <button
          type="submit"
          className="rounded-full border-4 border-ink bg-butter py-4 font-display text-xl font-bold text-ink shadow-[0_6px_0_var(--color-ink)] disabled:border-chalk/30 disabled:bg-transparent disabled:text-chalk/60 disabled:shadow-none"
          disabled
        >
          Войти
        </button>
      </form>

      <Link
        to="/tv"
        className="mt-10 self-start text-lg text-chalk/85 underline underline-offset-4 focus-visible:outline-4 focus-visible:outline-radish"
      >
        Открыть экран для телевизора
      </Link>

      <Potato className="pointer-events-none absolute right-[-60px] bottom-[-90px] w-72 -rotate-8" />
    </main>
  );
}
