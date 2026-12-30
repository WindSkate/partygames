import { useCallback, useState, type FormEvent } from 'react';
import { PLAYER_NAME_MAX_LENGTH, type PlayerPublic, type RoomView } from '@freepotato/protocol';
import { session } from '../lib/session.ts';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { settingValueText } from '../room/settingsText.ts';
import { ActionBar } from '../ui/ActionBar.tsx';
import { primaryButton } from '../ui/buttons.ts';
import { playerColor } from '../ui/playerColors.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { SettingsForm } from './SettingsForm.tsx';

const iconButton =
  'grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink outline-none focus-visible:ring-4 focus-visible:ring-radish';

const chipButton =
  'shrink-0 rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50';

export function PlayerLobby({ room, playerId }: { room: RoomView; playerId: string }) {
  const action = useAction();
  const kick = useAction();
  const [renaming, setRenaming] = useState(false);
  /** The player whose captain actions are unfolded, and the one about to be removed. */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [kickTarget, setKickTarget] = useState<PlayerPublic | null>(null);
  const cancelKick = useCallback(() => setKickTarget(null), []);
  const isCaptain = room.captainId === playerId;
  const captain = room.players.find((player) => player.id === room.captainId);
  const missing = Math.max(0, room.minPlayers - room.players.length);

  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-3">
        {room.players.map((player) =>
          renaming && player.id === playerId ? (
            <RenameForm key={player.id} player={player} onDone={() => setRenaming(false)} />
          ) : (
            <li
              key={player.id}
              className={`flex flex-col gap-3 rounded-2xl border-4 border-ink px-4 py-3 text-ink ${
                player.connected ? '' : 'opacity-55'
              }`}
              style={{ backgroundColor: playerColor(player.colorIndex) }}
            >
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">
                  {player.name}
                  {player.id === playerId && <span className="font-sans font-medium"> (вы)</span>}
                  {!player.connected && (
                    <span className="font-sans text-base font-medium"> · не в сети</span>
                  )}
                </span>
                {player.id === room.captainId && (
                  <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-butter">
                    капитан
                  </span>
                )}
                {player.id === playerId && (
                  <button
                    type="button"
                    className={iconButton}
                    aria-label="Изменить имя"
                    title="Изменить имя"
                    onClick={() => setRenaming(true)}
                  >
                    <PencilIcon />
                  </button>
                )}
                {isCaptain && player.id !== playerId && (
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Действия с игроком ${player.name}`}
                    aria-expanded={menuFor === player.id}
                    onClick={() => setMenuFor(menuFor === player.id ? null : player.id)}
                  >
                    <DotsIcon />
                  </button>
                )}
              </div>
              {isCaptain && menuFor === player.id && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={chipButton}
                    onClick={() =>
                      void action
                        .run(() => request('room:transferCaptain', { playerId: player.id }))
                        .then(() => setMenuFor(null))
                    }
                    disabled={action.busy}
                  >
                    Сделать капитаном
                  </button>
                  <button
                    type="button"
                    className={chipButton}
                    onClick={() => {
                      kick.reset();
                      setKickTarget(player);
                    }}
                  >
                    Удалить из комнаты
                  </button>
                </div>
              )}
            </li>
          ),
        )}
      </ul>

      {isCaptain ? (
        <>
          <h2 className="font-display text-xl font-bold text-butter">Настройки</h2>
          <SettingsForm room={room} />
          <ActionBar>
            {action.error && (
              <p role="alert" className="font-semibold text-radish">
                {action.error}
              </p>
            )}
            <button
              type="button"
              className={primaryButton}
              disabled={missing > 0 || action.busy}
              onClick={() => void action.run(() => request('room:start', {}))}
            >
              Начать игру
            </button>
            {missing > 0 && (
              <p className="text-center text-chalk/80">Нужно ещё игроков: {missing}</p>
            )}
          </ActionBar>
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

      {!isCaptain && action.error && (
        <p role="alert" className="font-semibold text-radish">
          {action.error}
        </p>
      )}

      {kickTarget && (
        <ConfirmDialog
          title={`Удалить игрока ${kickTarget.name}?`}
          text="Вернуться в комнату можно будет по её коду."
          confirmLabel="Удалить"
          cancelLabel="Отмена"
          busy={kick.busy}
          error={kick.error}
          onConfirm={() =>
            void kick
              .run(() => request('room:kick', { playerId: kickTarget.id }))
              .then((result) => {
                if (!result.ok) return;
                setKickTarget(null);
                setMenuFor(null);
              })
          }
          onCancel={cancelKick}
        />
      )}
    </div>
  );
}

/** Inline editor that takes the place of the player's own row in the list. */
function RenameForm({ player, onDone }: { player: PlayerPublic; onDone: () => void }) {
  const [name, setName] = useState(player.name);
  const action = useAction();
  const trimmed = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (trimmed === player.name) {
      onDone();
      return;
    }
    const result = await action.run(() => request('player:rename', { name: trimmed }));
    if (result.ok) {
      // The join form suggests this name next time.
      session.setName(trimmed);
      onDone();
    }
  };

  return (
    <li
      className="flex flex-col gap-3 rounded-2xl border-4 border-ink px-4 py-3 text-ink"
      style={{ backgroundColor: playerColor(player.colorIndex) }}
    >
      <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
        <label className="flex flex-col gap-2">
          <span className="font-semibold">Новое имя</span>
          <input
            className="rounded-xl border-4 border-ink bg-chalk px-3 py-2 font-display text-lg font-bold text-ink focus:ring-4 focus:ring-radish focus:outline-none"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            autoComplete="nickname"
            autoFocus
          />
        </label>
        {action.error && (
          <p role="alert" className="font-semibold">
            {action.error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-full border-4 border-ink bg-ink py-2 font-display font-bold text-butter outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50"
            disabled={trimmed.length === 0 || action.busy}
          >
            Сохранить
          </button>
          <button type="button" className={`${chipButton} px-4`} onClick={onDone}>
            Отмена
          </button>
        </div>
      </form>
    </li>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path
        d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"
        className="stroke-ink"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <circle cx="5" cy="12" r="2" className="fill-ink" />
      <circle cx="12" cy="12" r="2" className="fill-ink" />
      <circle cx="19" cy="12" r="2" className="fill-ink" />
    </svg>
  );
}
