/** The finale's timing, shared by the screen and the phones so that no phone gives the winner away. */

export const PODIUM_SIZE = 3;
/** A breath before the first name, the pause between places, and an extra one before the winner. */
const START_MS = 1200;
const PLACE_MS = 1700;
const SUSPENSE_MS = 900;

/** When the winner is shown, counted from the start of the finale. */
export function winnerAt(playerCount: number): number {
  const places = Math.min(PODIUM_SIZE, Math.max(1, playerCount));
  return START_MS + (places - 1) * PLACE_MS + (places > 1 ? SUSPENSE_MS : 0);
}

export interface FinaleStep {
  /** Everyone of this rank and below is on the screen from now on. */
  rank: number;
  atMs: number;
}

/**
 * The order of the finale: those off the podium at once, then the podium from
 * its lowest place up. Players who tie come up together, in the slot of the
 * best of them. `ranks` are in the order of the standings, best first.
 */
export function finaleSteps(ranks: number[]): FinaleStep[] {
  const podium = ranks.slice(0, PODIUM_SIZE);
  const steps: FinaleStep[] = [...new Set(podium)].reverse().map((rank) => {
    const place = podium.indexOf(rank);
    return {
      rank,
      atMs:
        place === 0 ? winnerAt(ranks.length) : START_MS + (podium.length - 1 - place) * PLACE_MS,
    };
  });
  const lowest = podium.at(-1);
  if (lowest !== undefined && ranks.some((rank) => rank > lowest)) {
    steps.unshift({ rank: lowest + 1, atMs: 0 });
  }
  return steps;
}
