import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SettingValue } from '@freepotato/protocol';
import type { CardsSetting } from '../room/settingsText.ts';

/** How far the edges fade when cards are cut off there. */
const FADE_PX = 96;

/**
 * Every option of a `cards` setting as a row of cards on the screen, so the
 * whole room sees what the captain picks. The chosen card is highlighted and
 * the row slides to keep it in the middle when there are more cards than fit.
 */
export function OptionShelf({
  setting,
  value,
  chooser,
}: {
  setting: CardsSetting;
  value: SettingValue | undefined;
  /** Name of the captain, who picks; omitted while the room is empty. */
  chooser?: string | undefined;
}) {
  const current = value ?? setting.default;
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [scroll, setScroll] = useState({ offset: 0, left: false, right: false });
  // The first placement is instant; only later changes of the choice slide.
  const [animated, setAnimated] = useState(false);

  useLayoutEffect(() => {
    const view = viewport.current;
    const list = track.current;
    if (!view || !list) return;
    // Layout sizes, not screen ones: ScaledStage's transform does not affect them.
    const max = Math.max(0, list.offsetWidth - view.clientWidth);
    const selected = list.querySelector<HTMLElement>('[aria-current="true"]');
    const center = selected
      ? selected.offsetLeft + selected.offsetWidth / 2 - view.clientWidth / 2
      : 0;
    const offset = Math.round(Math.min(max, Math.max(0, center)));
    setScroll({ offset, left: offset > 0, right: offset < max });
  }, [current, setting.options]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnimated(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const edge = (cut: boolean) => (cut ? 'transparent' : 'black');
  const mask = `linear-gradient(to right, ${edge(scroll.left)}, black ${String(FADE_PX)}px, black calc(100% - ${String(FADE_PX)}px), ${edge(scroll.right)})`;

  return (
    <section aria-label={setting.label}>
      <div className="flex items-baseline justify-between gap-8">
        <h2 className="font-display text-[34px] font-bold text-chalk">{setting.label}</h2>
        <p className="min-w-0 truncate text-[28px] text-chalk/80">
          {chooser ? (
            <>
              Выбирает капитан <span className="font-semibold text-chalk">{chooser}</span>
            </>
          ) : (
            'Выбирает капитан на телефоне'
          )}
        </p>
      </div>
      <div
        ref={viewport}
        className="overflow-hidden pt-5 pb-7"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <ul
          ref={track}
          className={`relative flex w-max gap-6 ${
            animated
              ? 'transition-transform duration-500 ease-out motion-reduce:transition-none'
              : ''
          }`}
          style={{ transform: `translateX(-${String(scroll.offset)}px)` }}
        >
          {setting.options.map((option) => {
            const selected = option.value === current;
            return (
              <li
                key={option.value}
                aria-current={selected}
                data-testid="option-card"
                className={`flex h-[240px] w-[304px] shrink-0 flex-col rounded-[28px] border-[5px] p-6 transition duration-300 motion-reduce:transition-none ${
                  selected
                    ? '-translate-y-2 border-ink bg-butter text-ink shadow-[0_12px_0_var(--color-ink)]'
                    : 'border-chalk/25 bg-ink/30 text-chalk'
                }`}
              >
                <span className="line-clamp-2 font-display text-[30px] leading-[1.3] font-bold">
                  {option.label}
                </span>
                {option.description && (
                  <span
                    className={`mt-2 line-clamp-2 text-[24px] leading-snug ${
                      selected ? 'text-ink/80' : 'text-chalk/80'
                    }`}
                  >
                    {option.description}
                  </span>
                )}
                {option.badge && (
                  <span
                    className={`mt-auto self-start rounded-full px-4 py-1 text-[24px] font-semibold ${
                      selected ? 'bg-ink text-butter' : 'bg-chalk/15 text-chalk'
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
