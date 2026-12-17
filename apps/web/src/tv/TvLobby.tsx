import type { RoomView } from '@freepotato/protocol';
import { Wordmark } from '../ui/Wordmark.tsx';
import { CloseRoomButton } from './CloseRoomButton.tsx';
import { JoinQr } from './JoinQr.tsx';
import { PlayerBadge } from './PlayerBadge.tsx';
import { SettingsSummary } from './SettingsSummary.tsx';

const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

export function TvLobby({
  room,
  onStart,
  busy,
  error,
}: {
  room: RoomView;
  onStart: () => void;
  busy: boolean;
  error: string | null;
}) {
  const joinUrl = `${window.location.origin}/join?code=${room.code}`;
  const missing = Math.max(0, room.minPlayers - room.players.length);

  return (
    <div className="relative flex h-full gap-[96px] px-[96px] pt-[72px] pb-[80px]">
      <CloseRoomButton room={room} className="absolute top-[48px] right-[64px]" />
      <section className="flex w-[760px] shrink-0 flex-col">
        <Wordmark className="text-[44px] text-chalk" />
        <h1 className="mt-[56px] font-display text-[72px] leading-none font-extrabold text-chalk">
          {room.gameTitle}
        </h1>

        <ol className="mt-[48px] flex flex-col gap-6 text-[38px] leading-tight">
          <li>
            1. Откройте на телефоне{' '}
            <span className="font-semibold">{window.location.host}/join</span>
          </li>
          <li>2. Введите код комнаты</li>
        </ol>
        <div
          className="mt-4 font-display text-[200px] leading-none font-extrabold tracking-[0.08em] text-butter"
          data-testid="room-code"
        >
          {room.code}
        </div>

        <div className="mt-auto flex items-center gap-8">
          <JoinQr url={joinUrl} size={220} />
          <p className="text-[32px] leading-snug text-chalk/85">
            Или наведите камеру телефона на QR-код
            {isLocalHost && (
              <span className="mt-3 block text-[24px] text-radish">
                Экран открыт через localhost — телефоны по этому адресу не зайдут. Откройте экран по
                IP-адресу компьютера в сети.
              </span>
            )}
          </p>
        </div>
      </section>

      <section className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-display text-[48px] font-bold text-chalk">
          Игроки: {room.players.length} из {room.maxPlayers}
        </h2>

        {room.players.length === 0 ? (
          <p className="mt-8 max-w-[760px] text-[36px] leading-snug text-chalk/80">
            Пока никого. Первый, кто войдёт, станет капитаном и сможет начать игру со своего
            телефона.
          </p>
        ) : (
          <ul className="mt-8 grid grid-cols-2 content-start gap-5">
            {room.players.map((player) => (
              <PlayerBadge key={player.id} player={player} captain={player.id === room.captainId} />
            ))}
          </ul>
        )}

        <div className="mt-auto pt-8">
          <SettingsSummary room={room} />
        </div>

        <div className="mt-10 flex items-center gap-10">
          <button
            type="button"
            onClick={onStart}
            disabled={missing > 0 || busy}
            className="shrink-0 rounded-full border-[6px] border-ink bg-butter px-16 py-7 whitespace-nowrap font-display text-[44px] font-bold text-ink shadow-[0_12px_0_var(--color-ink)] outline-none focus-visible:ring-[10px] focus-visible:ring-radish active:translate-y-1 active:shadow-[0_4px_0_var(--color-ink)] disabled:border-chalk/30 disabled:bg-transparent disabled:text-chalk/55 disabled:shadow-none"
          >
            Начать игру
          </button>
          <p className="text-[28px] leading-snug text-chalk/80">
            {error ??
              (missing > 0
                ? `Нужно ещё игроков: ${missing}`
                : 'Начать можно здесь или с телефона капитана')}
          </p>
        </div>
      </section>
    </div>
  );
}
