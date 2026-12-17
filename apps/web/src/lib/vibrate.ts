/** Haptic patterns for the phone, in milliseconds (vibrate, pause, vibrate…). */
export const HAPTICS = {
  /** Something new to do: a question appeared. */
  nudge: [35],
  /** A tap was taken: an answer was sent. */
  tap: [18],
  right: [40, 60, 40],
  wrong: [220],
  win: [60, 50, 60, 50, 160],
} satisfies Record<string, number[]>;

/**
 * Vibrates the phone, where the browser allows it (not on iPhones, and only
 * after the page was tapped once). Reduced motion turns it off too.
 */
export function vibrate(pattern: keyof typeof HAPTICS): void {
  if (typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(HAPTICS[pattern]);
  } catch {
    // Some browsers throw instead of ignoring the call without a user gesture.
  }
}
