import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  NEWS_ENDING_MAX_ADDED,
  NEWS_GLUE_WORDS,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_HEADLINE_MAX_TILES,
  NEWS_HEADLINE_MIN_TILES,
  NEWS_PUNCTUATION,
  endingStemLength,
  headlineText,
  isEndingEdit,
  type NewsHandWord,
  type NewsTile,
  type NewsWord,
} from '@freepotato/protocol';
import { vibrate } from '../../lib/vibrate.ts';
import { primaryButton } from '../../ui/buttons.ts';

/** The words tiles print as, with no sources: the phone never knows them. */
export function tileWords(tiles: NewsTile[], hand: NewsHandWord[]): NewsWord[] {
  const byId = new Map(hand.map((word) => [word.id, word.text]));
  return tiles.map((tile) => ({
    text: tile.kind === 'hand' ? (tile.text ?? byId.get(tile.wordId) ?? '') : tile.text,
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
/** Buttons of the selected word and the ending editor; add a background colour. */
const actionButton =
  'min-h-11 whitespace-nowrap rounded-xl border-[3px] border-ink px-2 text-base font-semibold text-ink outline-none focus-visible:ring-4 focus-visible:ring-radish disabled:opacity-35';

/**
 * The headline composer: tap words to add them, tap a word in the headline
 * to select it (move it, change its ending, remove it), or drag it to a new
 * place. Every change is reported with `onChange`, so the server keeps the
 * draft.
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
  const [selectedKey, setSelectedKey] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);

  const tiles = items.map((item) => item.tile);
  const words = tileWords(tiles, hand);
  const length = headlineText({ leadIn: null, words }).length;
  const used = new Set(tiles.flatMap((tile) => (tile.kind === 'hand' ? [tile.wordId] : [])));
  const full = tiles.length >= NEWS_HEADLINE_MAX_TILES;
  const printable =
    tiles.length >= NEWS_HEADLINE_MIN_TILES &&
    tiles.some((tile) => tile.kind === 'hand') &&
    length <= NEWS_HEADLINE_MAX_LENGTH;
  const selectedIndex = locked ? -1 : items.findIndex((item) => item.key === selectedKey);
  const selected = items[selectedIndex];
  const selectedTile = selected?.tile;
  const selectedHandWord =
    selectedTile?.kind === 'hand'
      ? hand.find((word) => word.id === selectedTile.wordId)
      : undefined;
  // The order after a drag, read when the finger lifts.
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);

  const commit = (next: Item[]) => {
    setItems(next);
    onChange(next.map((item) => item.tile));
  };

  /** New tiles go after the selected one, or to the end; the new tile becomes selected. */
  const add = (tile: NewsTile) => {
    if (locked || full) return;
    vibrate('tap');
    const item = { key: nextKey.current++, tile };
    const at = selected ? selectedIndex + 1 : items.length;
    commit([...items.slice(0, at), item, ...items.slice(at)]);
    if (selected) setSelectedKey(item.key);
    setEditing(false);
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return items;
    const next = [...items];
    const [item] = next.splice(from, 1);
    if (item) next.splice(to, 0, item);
    return next;
  };

  const remove = () => {
    if (!selected) return;
    commit(items.filter((item) => item.key !== selected.key));
    setSelectedKey(null);
    setEditing(false);
  };

  const setEnding = (text: string) => {
    if (!selected || !selectedHandWord) return;
    const tile: NewsTile =
      text === selectedHandWord.text
        ? { kind: 'hand', wordId: selectedHandWord.id }
        : { kind: 'hand', wordId: selectedHandWord.id, text };
    commit(items.map((item) => (item.key === selected.key ? { ...item, tile } : item)));
    setEditing(false);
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
      setSelectedKey(null);
      setEditing(false);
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
    setSelectedKey(selectedKey === key ? null : key);
    setEditing(false);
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
          const isSelected = item.key === selected?.key;
          const isDragged = item.key === draggingKey;
          const text = words[index]?.text ?? '';
          const edited = item.tile.kind === 'hand' && item.tile.text !== undefined;
          return (
            <button
              key={item.key}
              ref={(element) => {
                if (element) tileElements.current.set(item.key, element);
                else tileElements.current.delete(item.key);
              }}
              type="button"
              aria-label={text}
              aria-pressed={isSelected}
              disabled={locked}
              onClick={() => onTileClick(item.key)}
              onPointerDown={(event) => onPointerDown(event, item.key)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              className={`touch-none rounded-lg border-2 border-ink px-2 py-0.5 font-display text-base font-bold uppercase transition-transform select-none ${
                item.tile.kind === 'hand' ? 'bg-butter' : 'bg-chalk'
              } ${edited ? 'underline decoration-radish decoration-2 underline-offset-4' : ''} ${
                isSelected ? 'ring-4 ring-radish' : ''
              } ${isDragged ? 'z-10 scale-110 shadow-[0_6px_0_var(--color-ink)]' : ''}`}
            >
              {text}
            </button>
          );
        })}
      </div>

      {selected && !editing && (
        <div role="toolbar" aria-label="Выбранное слово" className="flex gap-1.5">
          <button
            type="button"
            aria-label="Сдвинуть влево"
            disabled={selectedIndex === 0}
            onClick={() => commit(move(selectedIndex, selectedIndex - 1))}
            className={`${actionButton} w-10 shrink-0 bg-chalk text-xl`}
          >
            ←
          </button>
          <button
            type="button"
            aria-label="Сдвинуть вправо"
            disabled={selectedIndex === items.length - 1}
            onClick={() => commit(move(selectedIndex, selectedIndex + 1))}
            className={`${actionButton} w-10 shrink-0 bg-chalk text-xl`}
          >
            →
          </button>
          {selectedHandWord && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={`${actionButton} bg-chalk flex-1`}
            >
              Окончание
            </button>
          )}
          <button type="button" onClick={remove} className={`${actionButton} flex-1 bg-radish`}>
            Убрать
          </button>
        </div>
      )}

      {selected && editing && selectedHandWord && (
        <EndingEditor
          key={selected.key}
          word={selectedHandWord.text}
          current={words[selectedIndex]?.text ?? selectedHandWord.text}
          onDone={setEnding}
          onCancel={() => setEditing(false)}
        />
      )}

      <div className="flex justify-between gap-3 text-sm text-chalk/70">
        <span>
          {selected
            ? 'Новые слова встанут после выделенного'
            : 'Нажмите на слово в заголовке, чтобы двигать или менять его. Можно перетаскивать'}
        </span>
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
    </div>
  );
}

/**
 * Changes a word's ending: the stem is fixed, only the letters after it can
 * be typed, and the result must pass the same rule the server checks.
 */
function EndingEditor({
  word,
  current,
  onDone,
  onCancel,
}: {
  word: string;
  current: string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const stem = word.slice(0, endingStemLength(word));
  const [tail, setTail] = useState(current.slice(stem.length));
  const edited = stem + tail;
  const valid = edited === word || isEndingEdit(word, edited);
  const maxTail = word.length - stem.length + NEWS_ENDING_MAX_ADDED;

  return (
    <form
      aria-label="Окончание"
      className="flex flex-col gap-3 rounded-xl border-4 border-ink bg-chalk p-3 text-ink"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onDone(edited);
      }}
    >
      <label htmlFor="news-ending" className="text-sm text-ink/75">
        Окончание слова «{word}»: корень не меняется, можно добавить до {NEWS_ENDING_MAX_ADDED} букв
      </label>
      <div className="flex items-center font-display text-xl font-bold uppercase">
        <span className="text-ink/60">{stem}</span>
        <input
          id="news-ending"
          value={tail}
          maxLength={maxTail}
          autoFocus
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) =>
            setTail(event.target.value.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, ''))
          }
          className={`w-0 min-w-0 flex-1 border-b-4 bg-transparent font-display uppercase outline-none ${
            valid ? 'border-ink' : 'border-radish'
          }`}
        />
      </div>
      {!valid && (
        <p className="text-sm text-radish">
          Можно менять только последние буквы и добавить не больше {NEWS_ENDING_MAX_ADDED}.
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
        <button type="submit" disabled={!valid} className={`${actionButton} bg-butter`}>
          Готово
        </button>
        <button type="button" onClick={() => onDone(word)} className={`${actionButton} bg-chalk`}>
          Вернуть
        </button>
        <button type="button" onClick={onCancel} className={`${actionButton} bg-chalk`}>
          Отмена
        </button>
      </div>
    </form>
  );
}
