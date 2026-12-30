import { useId, useRef, useState } from 'react';
import type { GameSetting, RoomView, SettingValue } from '@freepotato/protocol';
import { request } from '../lib/socket.ts';
import { useAction } from '../lib/useAction.ts';
import { isCardsSetting, settingValueText } from '../room/settingsText.ts';

const MAX_SEGMENTS = 4;

const chip =
  'min-w-12 rounded-xl border-4 px-3 py-2 font-display font-bold outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50';
const card =
  'flex w-full items-center gap-3 rounded-2xl border-4 px-4 py-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-50';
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

  if (isCardsSetting(setting)) {
    return <CardsControl setting={setting} value={value} disabled={disabled} onChange={onChange} />;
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

type ChoiceSetting = Extract<GameSetting, { type: 'select' }>;
type Option = ChoiceSetting['options'][number];

/** A long list of cards (quiz packs), folded into the chosen one until tapped. */
function CardsControl({
  setting,
  value,
  disabled,
  onChange,
}: {
  setting: ChoiceSetting;
  value: SettingValue;
  disabled: boolean;
  onChange: (value: SettingValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const current = setting.options.find((option) => option.value === value);

  const choose = (option: Option) => {
    setOpen(false);
    // Brings the folded card back into view: the tapped one may be screens below it.
    toggle.current?.focus();
    if (option.value !== value) onChange(option.value);
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-lg font-semibold text-chalk">{setting.label}</span>
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${setting.label}: ${current?.label ?? 'не выбрано'}`}
        onClick={() => setOpen(!open)}
        className={`${card} scroll-mt-6 ${
          open ? 'border-chalk/60 text-chalk' : 'border-ink bg-butter text-ink'
        }`}
      >
        {open ? (
          // The chosen card is in the list below; showing it twice would confuse.
          <span className="flex-1 font-display text-lg font-bold">Выберите из списка</span>
        ) : (
          <CardContent option={current} selected />
        )}
        <svg
          viewBox="0 0 24 24"
          className={`size-6 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          <path
            d="M5 9l7 7 7-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div
          id={listId}
          className="flex flex-col gap-2"
          role="radiogroup"
          aria-label={setting.label}
        >
          {setting.options.map((option) => {
            const selected = option.value === value;
            const details = [option.description, option.badge].filter(Boolean).join(', ');
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                aria-description={details || undefined}
                disabled={disabled}
                onClick={() => choose(option)}
                className={`${card} ${
                  selected ? 'border-ink bg-butter text-ink' : 'border-chalk/30 text-chalk'
                }`}
              >
                <CardContent option={option} selected={selected} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CardContent({ option, selected }: { option: Option | undefined; selected: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 font-display text-lg leading-tight font-bold">
          {option?.label ?? 'Не выбрано'}
        </span>
        {option?.badge && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold ${
              selected ? 'bg-ink text-butter' : 'bg-chalk/15'
            }`}
          >
            {option.badge}
          </span>
        )}
      </span>
      {option?.description && (
        <span className={`text-sm leading-snug ${selected ? 'text-ink/75' : 'text-chalk/70'}`}>
          {option.description}
        </span>
      )}
    </span>
  );
}
