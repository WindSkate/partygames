import { PLAYER_COLOR_COUNT } from '@freepotato/protocol';

/**
 * Player colour slots; all carry ink-coloured text. None is close to butter,
 * the colour of buttons and choices, and the first eight, enough for most
 * rooms, are the easiest to tell apart.
 */
export const playerColors: readonly string[] = [
  '#8adcff', // sky
  '#ffa6d3', // pink
  '#b4ec51', // lime
  '#ff9147', // orange
  '#bda3ff', // lavender
  '#6bf0bd', // mint
  '#ff5c7a', // raspberry
  '#5a90ff', // blue
  '#b3bccb', // steel
  '#bf8a5c', // brown
  '#1fb5ba', // teal
  '#dd5fe6', // magenta
];

export function playerColor(colorIndex: number): string {
  return playerColors[colorIndex % PLAYER_COLOR_COUNT] ?? '#8adcff';
}
