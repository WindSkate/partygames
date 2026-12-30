/** Rough width of a name chip on the screen: bold 26 px letters plus its padding and border. */
const LETTER_PX = 16;
const CHIP_PX = 40;
const GAP_PX = 8;
/** Room for the "+3" chip that stands for the names left out. */
const MORE_PX = 80;

/** How many of the names fit one row of chips; the rest are counted in a "+N" chip. */
export function namesThatFit(names: string[], rowPx: number): number {
  const widths = names.map((name) => [...name].length * LETTER_PX + CHIP_PX);
  const total = widths.reduce((sum, width) => sum + width + GAP_PX, -GAP_PX);
  if (total <= rowPx) return names.length;
  let used = MORE_PX;
  let fit = 0;
  for (const width of widths) {
    used += width + GAP_PX;
    if (used > rowPx) break;
    fit++;
  }
  return fit;
}
