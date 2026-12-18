import type { RoomView } from '@freepotato/protocol';
import { Mascot } from '../ui/Mascot.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';
import { CloseRoomButton } from './CloseRoomButton.tsx';
import { shelfSetting } from '../room/settingsText.ts';
import { JoinQr } from './JoinQr.tsx';
import { OptionShelf } from './OptionShelf.tsx';
import { PlayerBadge } from './PlayerBadge.tsx';
import { SettingsSummary } from './SettingsSummary.tsx';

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
  const shelf = shelfSetting(room.settingDefs);
  const captain = room.players.find((player) => player.id === room.captainId);

  return (
    <div className="relative flex h-full gap-[72px] px-[80px] pt-[72px] pb-[72px]">
      <CloseRoomButton room={room} className="absolute top-[48px] right-[64px]" />
      {/* Sits looking up at the players, nods to the music; grins when someone joins (or leaves). */}
      <Mascot
        mood="sit"
        className="pointer-events-none absolute right-[56px] bottom-[16px] w-[180px]"
        reaction={{ type: 'wave', id: room.players.at(-1)?.id ?? '' }}
      />
      <section className="flex w-[680px] shrink-0 flex-col">
        <Wordmark className="text-[44px] text-chalk" />
        <h1 className="mt-[56px] font-display text-[72px] leading-none font-extrabold text-chalk">
          {room.gameTitle}
        </h1>

        {/* The QR code is the main way in; the link and the code are the fallback. */}
        <h2 className="mt-[48px] text-[34px] font-bold text-chalk/85">Подключайся по QR-коду</h2>
        <JoinQr url={joinUrl} size={280} className="mt-4" />

        <p className="mt-auto text-[30px] leading-tight font-medium text-chalk/75">
          или зайди на <span className="font-bold text-chalk">{window.location.host}/join</span>
          <br />и введи код комнаты
        </p>
        <div
          className="mt-3 font-display text-[150px] leading-none font-extrabold tracking-[0.08em] text-butter"
          data-testid="room-code"
        >
          {room.code}
        </div>
      </section>

      <section className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-display text-[44px] font-bold text-chalk">
          Игроки: {room.players.length} из {room.maxPlayers}
        </h2>

        {room.players.length === 0 ? (
          <p className="mt-6 text-[38px] leading-tight font-bold text-chalk/75">
            Зайдите кто-нить...
          </p>
        ) : (
          <ul className="mt-6 grid min-h-0 grid-cols-3 content-start gap-3 overflow-hidden">
            {room.players.map((player) => (
              <PlayerBadge key={player.id} player={player} captain={player.id === room.captainId} />
            ))}
          </ul>
        )}

        <div className="mt-auto pt-8">
          {shelf && (
            <OptionShelf setting={shelf} value={room.settings[shelf.id]} chooser={captain?.name} />
          )}
          <SettingsSummary room={room} skip={shelf} />
        </div>

        <div className="mt-6 flex items-center gap-10 pr-[220px]">
          <button
            type="button"
            onClick={onStart}
            disabled={missing > 0 || busy}
            className="shrink-0 rounded-full border-[6px] border-ink bg-butter px-14 py-6 whitespace-nowrap font-display text-[40px] font-bold text-ink shadow-[0_12px_0_var(--color-ink)] outline-none focus-visible:ring-[10px] focus-visible:ring-radish active:translate-y-1 active:shadow-[0_4px_0_var(--color-ink)] disabled:border-chalk/40 disabled:bg-transparent disabled:text-chalk/70 disabled:shadow-none"
          >
            Начать игру
          </button>
          <p
            className={`text-[28px] leading-snug ${error ? 'font-bold text-radish' : 'font-medium text-chalk/75'}`}
          >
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
