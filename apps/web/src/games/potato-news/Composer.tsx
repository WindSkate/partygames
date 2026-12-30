import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  NEWS_GLUE_WORDS,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_HEADLINE_MAX_TILES,
  NEWS_HEADLINE_MIN_TILES,
  NEWS_PUNCTUATION,
  headlineText,
  type NewsHandWord,
  type NewsTile,
  type NewsWord,
} from '@freepotato/protocol';
import { vibrate } from '../../lib/vibrate.ts';
import { ActionBar } from '../../ui/ActionBar.tsx';
import { primaryButton } from '../../ui/buttons.ts';

/** The words tiles print as, with no sources: the phone never knows them. */
export function tileWords(tiles: NewsTile[], hand: NewsHandWord[]): NewsWord[] {
  const byId = new Map(hand.map((word) => [word.id, word.text]));
  return tiles.map((tile) => ({
    text: tile.kind === 'hand' ? (byId.get(tile.wordId) ?? '') : tile.text,
    punct: tile.kind === 'punct',
    sourceId: null,
  }));
}

/** A tile with a key that stays the same while it moves, so a dragged tile keeps its element. */
interface Item {
  key: number;
  tile: NewsTile;
}

/** The pointer moves this far before a press on a headline tile becomes a drag. */
const DRAG_THRESHOLD_PX = 8;

const tileBase =
  'rounded-xl border-[3px] border-ink px-3 py-1.5 text-lg font-semibold outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-35';

/**
 * The headline composer: tap words to add them, tap a word in the headline
 * to remove it, drag it to move it. Every change is reported with
 * `onChange`, so the server keeps the draft.
 */
export function Composer({
  hand,
  leadIn,
  initialTiles,
  locked,
  onChange,
  onSubmit,
}: {
  hand: NewsHandWord[];
  leadIn: string | null;
  initialTiles: NewsTile[];
  locked: boolean;
  onChange: (tiles: NewsTile[]) => void;
  onSubmit: (tiles: NewsTile[]) => void;
}) {
  const nextKey = useRef(initialTiles.length);
  const [items, setItems] = useState<Item[]>(() =>
    initialTiles.map((tile, index) => ({ key: index, tile })),
  );

  const tiles = items.map((item) => item.tile);
  const words = tileWords(tiles, hand);
  const length = headlineText({ leadIn: null, words }).length;
  const used = new Set(tiles.flatMap((tile) => (tile.kind === 'hand' ? [tile.wordId] : [])));
  const full = tiles.length >= NEWS_HEADLINE_MAX_TILES;
  const printable =
    tiles.length >= NEWS_HEADLINE_MIN_TILES &&
    tiles.some((tile) => tile.kind === 'hand') &&
    length <= NEWS_HEADLINE_MAX_LENGTH;
  // The order after a drag, read when the finger lifts.
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);

  const commit = (next: Item[]) => {
    setItems(next);
    onChange(next.map((item) => item.tile));
  };

  const add = (tile: NewsTile) => {
    if (locked || full) return;
    vibrate('tap');
    commit([...items, { key: nextKey.current++, tile }]);
  };

  // Dragging: the tile under the finger trades places with the dragged one as it passes.
  const tileElements = useRef(new Map<number, HTMLElement>());
  const drag = useRef<{ key: number; pointerId: number; x: number; y: number; active: boolean }>(
    null,
  );
  const dragMoved = useRef(false);
  const [draggingKey, setDraggingKey] = useState<number | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, key: number) => {
    if (locked || event.button !== 0) return;
    drag.current = {
      key,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
    dragMoved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.active) {
      const distance = Math.hypot(event.clientX - current.x, event.clientY - current.y);
      if (distance < DRAG_THRESHOLD_PX) return;
      current.active = true;
      dragMoved.current = true;
      setDraggingKey(current.key);
    }
    const target = [...tileElements.current.entries()].find(([key, element]) => {
      if (key === current.key) return false;
      const rect = element.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    });
    if (!target) return;
    setItems((previous) => {
      const from = previous.findIndex((item) => item.key === current.key);
      const to = previous.findIndex((item) => item.key === target[0]);
      if (from === -1 || to === -1) return previous;
      const next = [...previous];
      const [item] = next.splice(from, 1);
      if (item) next.splice(to, 0, item);
      return next;
    });
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!current.active) return;
    setDraggingKey(null);
    vibrate('tap');
    onChange(latest.current.map((item) => item.tile));
  };

  const onTileClick = (key: number) => {
    // A drag ends with a click on the same tile; it is not a tap.
    if (dragMoved.current) {
      dragMoved.current = false;
      return;
    }
    if (locked) return;
    commit(items.filter((item) => item.key !== key));
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        aria-label="Заголовок"
        className="flex min-h-[112px] flex-wrap content-start items-center gap-1.5 rounded-xl border-4 border-ink bg-chalk p-3 text-ink"
      >
        {leadIn && (
          <span className="mr-1 font-display text-base font-bold text-ink/60 uppercase">
            {leadIn}
          </span>
        )}
        {items.length === 0 && (
          <span className="text-base text-ink/60">Нажимайте на слова ниже</span>
        )}
        {items.map((item, index) => {
          const isDragged = item.key === draggingKey;
          const text = words[index]?.text ?? '';
          return (
            <button
              key={item.key}
              ref={(element) => {
                if (element) tileElements.current.set(item.key, element);
                else tileElements.current.delete(item.key);
              }}
              type="button"
              aria-label={`Убрать «${text}»`}
              disabled={locked}
              onClick={() => onTileClick(item.key)}
              onPointerDown={(event) => onPointerDown(event, item.key)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              className={`touch-none rounded-lg border-2 border-ink px-2 py-0.5 font-display text-base font-bold uppercase transition-transform select-none ${
                item.tile.kind === 'hand' ? 'bg-butter' : 'bg-chalk'
              } ${isDragged ? 'z-10 scale-110 shadow-[0_6px_0_var(--color-ink)]' : ''}`}
            >
              {text}
            </button>
          );
        })}
      </div>

      <div className="flex justify-between gap-3 text-sm text-chalk/70">
        <span>Нажмите на слово в заголовке, чтобы убрать его. Перетащите, чтобы передвинуть</span>
        <span className={`shrink-0 ${length > NEWS_HEADLINE_MAX_LENGTH ? 'text-radish' : ''}`}>
          {length}/{NEWS_HEADLINE_MAX_LENGTH}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-chalk/75">Ваши слова</span>
        <ul aria-label="Ваши слова" className="flex flex-wrap gap-2">
          {hand.map((word) => (
            <li key={word.id}>
              <button
                type="button"
                disabled={locked || full || used.has(word.id)}
                onClick={() => add({ kind: 'hand', wordId: word.id })}
                className={`${tileBase} bg-chalk text-ink`}
              >
                {word.text}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-chalk/75">Связки и знаки — сколько угодно</span>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {NEWS_GLUE_WORDS.map((text) => (
            <button
              key={text}
              type="button"
              disabled={locked || full}
              onClick={() => add({ kind: 'glue', text })}
              className={`${tileBase} shrink-0 bg-ink/40 text-chalk`}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-6 gap-2">
          {NEWS_PUNCTUATION.map((text) => (
            <button
              key={text}
              type="button"
              aria-label={`Знак ${text}`}
              disabled={locked || full}
              onClick={() => add({ kind: 'punct', text })}
              className={`${tileBase} bg-ink/40 text-chalk`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <ActionBar>
        <button
          type="button"
          className={primaryButton}
          disabled={!printable || locked}
          onClick={() => {
            if (!printable || locked) return;
            vibrate('tap');
            onSubmit(tiles);
          }}
        >
          Сдать в печать
        </button>
      </ActionBar>
    </div>
  );
}
