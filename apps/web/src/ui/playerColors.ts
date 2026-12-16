/** Player colour slots (PLAYER_COLOR_COUNT of them); all carry ink-coloured text. */
const colors = [
  '#ffd54f',
  '#ff5c7a',
  '#5ee6b0',
  '#7fd3ff',
  '#ffa26b',
  '#c9a7ff',
  '#c6f26b',
  '#ff9bd2',
] as const;

export function playerColor(colorIndex: number): string {
  return colors[colorIndex % colors.length] ?? colors[0];
}
