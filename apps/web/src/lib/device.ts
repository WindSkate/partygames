/**
 * A phone held upright. TVs and computers are always landscape, so this never
 * sends a screen to the phone pages.
 */
export function isPhoneScreen(): boolean {
  return window.matchMedia('(orientation: portrait) and (max-width: 767px)').matches;
}
