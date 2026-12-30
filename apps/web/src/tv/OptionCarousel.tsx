import { useEffect, useState } from 'react';
import type { SettingValue } from '@freepotato/protocol';
import { settingValueText, type CardsSetting } from '../room/settingsText.ts';
import {
  REST_MS,
  SLIDE_MS,
  VISIBLE_CARDS,
  advance,
  moveTo,
  optionAt,
  startAt,
} from './carousel.ts';

/** Three cards and the gaps between them fill the lobby's 1024 px column. */
const CARD_PX = 325;
const GAP_PX = 24;
const STEP_PX = CARD_PX + GAP_PX;
/** The column's distance to the screen's edge, where the next card peeks out. */
const PEEK_PX = 72;

/**
 * Every option of a `cards` setting as a row of cards that keeps turning, so
 * the whole room sees what there is to pick from. The heading always names the
 * captain's choice; a new choice brings its card to the middle for a while.
 */
export function OptionCarousel({
  setting,
  value,
}: {
  setting: CardsSetting;
  value: SettingValue | undefined;
}) {
  const { options } = setting;
  const count = options.length;
  const current = value ?? setting.default;
  const chosen = Math.max(
    0,
    options.findIndex((option) => option.value === current),
  );
  const turning = count > VISIBLE_CARDS;

  const [state, setState] = useState(() => startAt(chosen, count));
  if (state.chosen !== chosen) setState(moveTo(state, chosen, count));

  const { position } = state;
  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => {
      // Without motion the row moves only to show a new choice.
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      setState(advance);
    }, SLIDE_MS + REST_MS);
    return () => clearTimeout(timer);
  }, [turning, position, chosen]);

  // One spare card on the left and two on the right (the peeking one and the next).
  const first = turning ? state.from - 1 : 0;
  const last = turning ? state.to + VISIBLE_CARDS + 1 : count - 1;
  const cards = Array.from({ length: last - first + 1 }, (_, index) => first + index);

  const mask = `linear-gradient(to right, transparent, black ${String(GAP_PX)}px, black calc(100% - ${String(PEEK_PX)}px), transparent)`;

  return (
    <section aria-label={setting.label}>
      {/* On its own line, so the longest names fit the heading. */}
      <p className="text-[28px] leading-none font-medium text-chalk/75">Выбирает капитан</p>
      <h2 className="mt-1 truncate font-display text-[34px] font-bold text-chalk">
        {setting.label}: <span className="text-butter">{settingValueText(setting, current)}</span>
      </h2>
      {/* Reaches into the margins: cards fade out on the left, the next one peeks on the right. */}
      <div
        className="overflow-hidden pt-5 pb-7"
        style={{
          marginLeft: -GAP_PX,
          paddingLeft: GAP_PX,
          marginRight: -PEEK_PX,
          maskImage: mask,
          WebkitMaskImage: mask,
        }}
      >
        <ul
          className="relative h-[240px] transition-transform ease-in-out motion-reduce:transition-none"
          style={{
            transform: `translateX(${String(-position * STEP_PX)}px)`,
            transitionDuration: `${String(SLIDE_MS)}ms`,
          }}
        >
          {cards.map((place) => {
            const index = optionAt(place, count);
            const option = options[index];
            if (!option) return null;
            const selected = option.value === current;
            const inView = place >= position && place < position + VISIBLE_CARDS;
            return (
              <li
                key={place}
                aria-hidden={!inView}
                aria-current={selected}
                data-testid="option-card"
                className={`absolute top-0 flex h-full flex-col rounded-[28px] border-[5px] px-4 py-5 transition duration-300 motion-reduce:transition-none ${
                  selected
                    ? '-translate-y-2 border-ink bg-butter text-ink shadow-[0_12px_0_var(--color-ink)]'
                    : 'border-chalk/25 bg-ink/30 text-chalk'
                }`}
                style={{ left: place * STEP_PX, width: CARD_PX }}
              >
                <span className="line-clamp-2 shrink-0 font-display text-[29px] leading-[1.3] font-bold tracking-[-0.01em] wrap-break-word">
                  {option.label}
                </span>
                {option.description && (
                  <span
                    className={`mt-2 line-clamp-2 text-[24px] leading-[1.25] font-medium ${
                      selected ? 'text-ink/75' : 'text-chalk/70'
                    }`}
                  >
                    {option.description}
                  </span>
                )}
                {option.badge && (
                  <span
                    className={`mt-auto text-[24px] leading-none font-medium ${
                      selected ? 'text-ink/70' : 'text-chalk/70'
                    }`}
                  >
                    {option.badge}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
