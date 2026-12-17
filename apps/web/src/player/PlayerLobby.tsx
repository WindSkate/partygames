import type { RoomView } from '@freepotato/protocol';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { settingValueText } from '../room/settingsText.ts';
import { primaryButton } from '../ui/buttons.ts';
import { playerColor } from '../ui/playerColors.ts';
import { SettingsForm } from './SettingsForm.tsx';

export function PlayerLobby({ room, playerId }: { room: RoomView; playerId: string }) {
  const action = useAction();
  const isCaptain = room.captainId === playerId;
  const captain = room.players.find((player) => player.id === room.captainId);
  const missing = Math.max(0, room.minPlayers - room.players.length);

  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-3">
        {room.players.map((player) => (
          <li
            key={player.id}
            className={`flex items-center gap-3 rounded-2xl border-4 border-ink px-4 py-3 text-ink ${
              player.connected ? '' : 'opacity-55'
            }`}
            style={{ backgroundColor: playerColor(player.colorIndex) }}
          >
            <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">
              {player.name}
              {player.id === playerId && <span className="font-sans font-medium"> (вы)</span>}
            </span>
            {player.id === room.captainId && (
              <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-butter">
                капитан
              </span>
            )}
            {isCaptain && player.id !== playerId && (
              <button
                type="button"
                className="rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-radish"
                onClick={() =>
                  void action.run(() => request('room:transferCaptain', { playerId: player.id }))
                }
                disabled={action.busy}
              >
                Сделать капитаном
              </button>
            )}
          </li>
        ))}
      </ul>

      {isCaptain ? (
        <>
          <h2 className="font-display text-xl font-bold text-butter">Настройки</h2>
          <SettingsForm room={room} />
          <button
            type="button"
            className={primaryButton}
            disabled={missing > 0 || action.busy}
            onClick={() => void action.run(() => request('room:start', {}))}
          >
            Начать игру
          </button>
          {missing > 0 && <p className="text-center text-chalk/80">Нужно ещё игроков: {missing}</p>}
        </>
      ) : (
        <>
          {room.settingDefs.length > 0 && (
            <dl className="flex flex-col gap-1 text-chalk/85">
              {room.settingDefs.map((setting) => (
                <div key={setting.id} className="flex justify-between gap-4">
                  <dt>{setting.label}</dt>
                  <dd className="font-semibold text-chalk">
                    {settingValueText(setting, room.settings[setting.id])}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="text-lg text-chalk/85">
            {captain
              ? `Капитан ${captain.name} начнёт игру, когда все соберутся.`
              : 'Ждём начала игры.'}
          </p>
        </>
      )}

      {action.error && (
        <p role="alert" className="font-semibold text-radish">
          {action.error}
        </p>
      )}
    </div>
  );
}
