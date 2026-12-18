import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PLAYER_NAME_MAX_LENGTH, ROOM_CODE_LENGTH } from '@freepotato/protocol';
import { session } from '../lib/session.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { primaryButton } from '../ui/buttons.ts';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';

const fieldClass =
  'rounded-2xl border-4 border-ink bg-chalk px-4 py-3 text-ink placeholder:text-ink/30 focus:ring-4 focus:ring-radish focus:outline-none';

/** Player entry point on a phone: room code (from the TV or the QR link) and a name. */
export function PlayerHome() {
  const [params] = useSearchParams();
  const codeFromLink = (params.get('code') ?? '').toUpperCase();
  const [code, setCode] = useState(codeFromLink);
  const [name, setName] = useState(session.getName);
  const navigate = useNavigate();
  const join = useAction();

  // Scanning the QR again after a reload returns the player to their seat.
  if (codeFromLink && session.getPlayerToken(codeFromLink)) {
    return <Navigate to={`/play/${codeFromLink}`} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const roomCode = code.trim().toUpperCase();
    const rejoinToken = session.getLeftToken(roomCode);
    const result = await join.run(() =>
      request('player:join', {
        code: roomCode,
        name: name.trim(),
        ...(rejoinToken ? { rejoinToken } : {}),
      }),
    );
    if (result.ok) {
      session.setLeftToken(roomCode, null);
      session.setPlayerToken(roomCode, result.token);
      session.setName(name.trim());
      void navigate(`/play/${roomCode}`);
    }
  };

  const ready = code.trim().length === ROOM_CODE_LENGTH && name.trim().length > 0;

  return (
    <main className="relative mx-auto flex min-h-full max-w-md flex-col overflow-hidden px-6 pt-10 pb-48">
      <Wordmark className="text-2xl text-chalk" />

      <form className="mt-12 flex flex-col gap-6" onSubmit={(event) => void submit(event)}>
        <label className="flex flex-col gap-3">
          <span className="font-display text-3xl font-bold text-butter">Код комнаты</span>
          <input
            className={`${fieldClass} text-center font-display text-4xl font-bold tracking-[0.3em] uppercase`}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={ROOM_CODE_LENGTH}
            placeholder="ABCD"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="room-code-hint"
          />
        </label>
        <p id="room-code-hint" className="-mt-3 text-lg text-chalk/80">
          Четыре буквы с экрана телевизора
        </p>

        <label className="flex flex-col gap-3">
          <span className="font-display text-2xl font-bold text-butter">Ваше имя</span>
          <input
            className={`${fieldClass} text-2xl font-semibold`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            placeholder="Как вас показать на экране"
            autoComplete="nickname"
          />
        </label>

        {join.error && (
          <p role="alert" className="text-lg font-semibold text-radish">
            {join.error}
          </p>
        )}

        <button type="submit" className={primaryButton} disabled={!ready || join.busy}>
          Войти
        </button>
      </form>

      {/* Hidden on phones: there the main menu would send them straight back here. */}
      <Link
        to="/"
        className="mt-10 self-start max-md:portrait:hidden text-lg text-chalk/85 underline underline-offset-4 focus-visible:outline-4 focus-visible:outline-radish"
      >
        Главное меню
      </Link>

      <Potato className="pointer-events-none absolute right-[-60px] bottom-[-90px] w-72 -rotate-8" />
    </main>
  );
}
