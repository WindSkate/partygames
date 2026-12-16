/** Russian plural form: plural(5, ['очко', 'очка', 'очков']) → 'очков'. */
export function plural(count: number, forms: readonly [string, string, string]): string {
  const mod10 = Math.abs(count) % 10;
  const mod100 = Math.abs(count) % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export const pointsWord = (count: number) => plural(count, ['очко', 'очка', 'очков']);
