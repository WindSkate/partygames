import { Link } from 'react-router';

/** Player entry point on a phone. Joining by room code arrives in stage 1. */
export function PlayerHome() {
  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-8 p-6">
      <h1 className="text-center text-5xl font-black text-potato">freepotato</h1>

      <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()}>
        <label className="flex flex-col gap-2">
          <span className="text-white/70">Код комнаты</span>
          <input
            className="rounded-xl bg-white/10 px-4 py-3 text-center text-3xl tracking-[0.4em] uppercase"
            maxLength={4}
            placeholder="ABCD"
            disabled
          />
        </label>
        <button
          type="submit"
          className="rounded-xl bg-potato py-4 text-xl font-bold text-night disabled:opacity-50"
          disabled
        >
          Войти (скоро)
        </button>
      </form>

      <Link to="/tv" className="text-center text-white/60 underline">
        Открыть экран игры (для ТВ или ПК)
      </Link>
    </main>
  );
}
