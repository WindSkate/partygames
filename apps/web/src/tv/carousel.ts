/** Where the carousel stands, in cards from the first one; grows without end as it turns. */
export interface CarouselState {
  /** The leftmost card in view. */
  position: number;
  /** The span of positions passed since the last rest: its cards must stay drawn. */
  from: number;
  to: number;
  /** The option the captain chose when the carousel last moved to it. */
  chosen: number;
}

/** Cards that fit the column whole. */
export const VISIBLE_CARDS = 3;
export const SLIDE_MS = 700;
/** Time to read the cards between two steps, and to notice a new choice. */
export const REST_MS = 5000;

/** Index of the option drawn at a position, for positions of either sign. */
export function optionAt(position: number, count: number): number {
  return ((position % count) + count) % count;
}

/** The chosen card goes to the middle of the view. */
function homeOf(chosen: number, count: number): number {
  return count > VISIBLE_CARDS ? chosen - Math.floor(VISIBLE_CARDS / 2) : 0;
}

export function startAt(chosen: number, count: number): CarouselState {
  const position = homeOf(chosen, count);
  return { position, from: position, to: position, chosen };
}

/** One card on. */
export function advance(state: CarouselState): CarouselState {
  const position = state.position + 1;
  return { ...state, position, from: state.position, to: position };
}

/** To a newly chosen card, whichever way round is shorter. */
export function moveTo(state: CarouselState, chosen: number, count: number): CarouselState {
  let steps = optionAt(homeOf(chosen, count) - state.position, count);
  if (steps > count / 2) steps -= count;
  const position = state.position + steps;
  return {
    position,
    // Choices may change faster than the row slides, so the span only grows here.
    from: Math.min(state.from, position),
    to: Math.max(state.to, position),
    chosen,
  };
}
