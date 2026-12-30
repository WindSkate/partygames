import { createContext, useContext, useEffect } from 'react';

/**
 * What the screen shows behind its content. Spotlights belong to the quiz,
 * a newspaper page to Potato News; each changes from phase to phase.
 */
export type BackdropLook =
  /** Dim, for a question. */
  | 'lights-calm'
  | 'lights-bright'
  /** Green, while the right answer is shown. */
  | 'lights-correct'
  /** Butter, all on the winner. */
  | 'lights-winner'
  | PageLook;

export interface Backdrop {
  look: BackdropLook;
  /** The point of the stage all lights turn to; without it they turn anywhere. */
  target?: Point;
}

export interface Point {
  x: number;
  y: number;
}

export const BackdropContext = createContext<(backdrop: Backdrop | null) => void>(() => undefined);

/**
 * Sets the screen's backdrop while the component is mounted. With `undefined`
 * it leaves the choice to another component.
 */
export function useBackdrop(look: BackdropLook | undefined, target?: Point): void {
  const setBackdrop = useContext(BackdropContext);
  const x = target?.x;
  const y = target?.y;
  useEffect(() => {
    if (!look) return;
    setBackdrop(x === undefined || y === undefined ? { look } : { look, target: { x, y } });
    return () => setBackdrop(null);
  }, [setBackdrop, look, x, y]);
}

/** One spotlight, in the stage's pixels and degrees; 0° shines straight down, positive to the left. */
export interface Light {
  x: number;
  angle: number;
}

export const LIGHT_COUNT = 3;
/** The lights hang above the stage's top edge. */
export const LIGHT_Y = -130;
const WIDTH = 1920;
const HEIGHT = 1080;
const MAX_ANGLE = 40;
/** A light must visibly move between two phases, along the rail or by turning. */
const MIN_SHIFT = 160;
const MIN_TURN = 12;
const TRIES = 8;

/**
 * Three lights in new random places, each shining a random way or, with a
 * target, all on it. Each keeps to its own third of the rail, so they never
 * bunch up on one side.
 */
export function aimLights(
  previous: readonly Light[] | null,
  target?: Point,
  random: () => number = Math.random,
): Light[] {
  const third = WIDTH / LIGHT_COUNT;
  return Array.from({ length: LIGHT_COUNT }, (_, index) => {
    const before = previous?.[index];
    let light: Light = { x: 0, angle: 0 };
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const x = third * (index + 0.1 + random() * 0.8);
      const at = target ?? { x: random() * WIDTH, y: HEIGHT };
      const angle = (Math.atan2(x - at.x, at.y - LIGHT_Y) * 180) / Math.PI;
      // A target is always hit; a random direction stays steep enough to look like a spotlight.
      light = { x, angle: target ? angle : Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle)) };
      if (
        !before ||
        Math.abs(light.x - before.x) >= MIN_SHIFT ||
        Math.abs(light.angle - before.angle) >= MIN_TURN
      ) {
        break;
      }
    }
    return light;
  });
}

/**
 * How the newspaper page lies behind each part of Potato News: its shift in
 * shares of the window and its turn in degrees.
 */
export const PAGES = {
  'page-lobby': { x: 0, y: 0, angle: -8 },
  /** Rules, writing and the standings. */
  'page-writing': { x: -0.1, y: -0.12, angle: -4 },
  /** The press and the vote. */
  'page-press': { x: 0.08, y: -0.06, angle: 6 },
  'page-result': { x: -0.06, y: 0.1, angle: -6 },
  /** The finished issue. */
  'page-front': { x: 0.05, y: 0.04, angle: 4 },
} satisfies Record<string, { x: number; y: number; angle: number }>;
export type PageLook = keyof typeof PAGES;

/** The page's own size; it is stretched to cover the window at any turn. */
const PAGE_SIZE = 2400;
const COLUMN = 360;
const GUTTER = 40;
/**
 * The thinnest bar. Everything on the page is thicker than the letters in
 * front of it, so the eye takes it for shapes and never for more text.
 */
export const MIN_BAR = 28;
const LINE_STEP = 54;

/**
 * A laid out newspaper page as an SVG image: columns of headlines, pictures and
 * lines of text, all large plain bars. The same page every time.
 */
export function newspaperPage(): string {
  const bars: string[] = [];
  const bar = (x: number, y: number, width: number, height: number) =>
    bars.push(
      `<rect x='${x.toFixed(0)}' y='${y.toFixed(0)}' width='${width.toFixed(0)}' height='${height.toFixed(0)}' rx='7'/>`,
    );
  for (let column = 0; column * (COLUMN + GUTTER) < PAGE_SIZE; column++) {
    const x = column * (COLUMN + GUTTER) + GUTTER / 2;
    // Columns start at different heights, so stories do not line up in rows.
    let y = -((column * 175) % 400);
    for (let story = column; y < PAGE_SIZE; story++) {
      const headline = [80, 60, 94, 66][story % 4] ?? 66;
      bar(x, y, COLUMN, headline);
      bar(x, y + headline + 18, COLUMN * (0.55 + (story % 3) * 0.15), headline);
      y += 2 * headline + 54;
      if (story % 2 === 0) {
        const picture = 226 + (story % 3) * 40;
        bar(x, y, COLUMN, picture);
        y += picture + 36;
      }
      const lines = 3 + (story % 2);
      for (let line = 0; line < lines; line++) {
        bar(x, y, line === lines - 1 ? COLUMN * 0.6 : COLUMN, MIN_BAR);
        y += LINE_STEP;
      }
      y += 40;
    }
  }
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${String(PAGE_SIZE)}' height='${String(PAGE_SIZE)}' viewBox='0 0 ${String(PAGE_SIZE)} ${String(PAGE_SIZE)}'>${bars.join('')}</svg>`;
}
