import type { GameSetting, RoomView, SettingValue } from '@freepotato/protocol';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { settingValueText } from '../room/settingsText.ts';

const MAX_SEGMENTS = 4;

const chip =
  'min-w-12 rounded-xl border-4 px-3 py-2 font-display font-bold outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50';
const chipOn = `${chip} border-ink bg-butter text-ink`;
const chipOff = `${chip} border-chalk/30 text-chalk`;

/** Lobby settings editor for the captain's phone; changes apply on the server at once. */
export function SettingsForm({ room }: { room: RoomView }) {
  const action = useAction();
  const change = (id: string, value: SettingValue) =>
    void action.run(() => request('room:updateSettings', { settings: { [id]: value } }));

  return (
    <section className="flex flex-col gap-5" aria-label="Настройки игры">
      {room.settingDefs.map((setting) => (
        <SettingControl
          key={setting.id}
          setting={setting}
          value={room.settings[setting.id] ?? setting.default}
          disabled={action.busy}
          onChange={(value) => change(setting.id, value)}
        />
      ))}
      {action.error && (
        <p role="alert" className="font-semibold text-radish">
          {action.error}
        </p>
      )}
    </section>
  );
}

function SettingControl({
  setting,
  value,
  disabled,
  onChange,
}: {
  setting: GameSetting;
  value: SettingValue;
  disabled: boolean;
  onChange: (value: SettingValue) => void;
}) {
  const label = <span className="text-lg font-semibold text-chalk">{setting.label}</span>;

  if (setting.type === 'toggle') {
    return (
      <div className="flex items-center justify-between gap-4">
        {label}
        <button
          type="button"
          role="switch"
          aria-checked={value === true}
          aria-label={setting.label}
          disabled={disabled}
          onClick={() => onChange(value !== true)}
          className={value === true ? chipOn : chipOff}
        >
          {value === true ? 'Вкл' : 'Выкл'}
        </button>
      </div>
    );
  }

  if (setting.type === 'number') {
    const current = typeof value === 'number' ? value : setting.default;
    return (
      <div className="flex flex-col gap-2">
        {label}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={chipOff}
            aria-label={`${setting.label}: меньше`}
            disabled={disabled || current - setting.step < setting.min}
            onClick={() => onChange(current - setting.step)}
          >
            −
          </button>
          <span className="w-20 text-center font-display text-lg font-bold tabular-nums">
            {settingValueText(setting, current)}
          </span>
          <button
            type="button"
            className={chipOff}
            aria-label={`${setting.label}: больше`}
            disabled={disabled || current + setting.step > setting.max}
            onClick={() => onChange(current + setting.step)}
          >
            +
          </button>
        </div>
      </div>
    );
  }

  if (setting.options.length <= MAX_SEGMENTS) {
    return (
      <div className="flex flex-col gap-2">
        {label}
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={setting.label}>
          {setting.options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={value === option.value ? chipOn : chipOff}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <label className="flex flex-col gap-2">
      {label}
      <select
        className="rounded-xl border-4 border-ink bg-chalk px-3 py-2 font-semibold text-ink focus:ring-4 focus:ring-radish focus:outline-none"
        value={String(value)}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {setting.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
