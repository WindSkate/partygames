import type { ReactNode } from 'react';

/**
 * Keeps the phone's main action in sight: sticks to the bottom of the screen
 * while its parent scrolls under it, and sits in the normal flow when all fits.
 * Must be the last child of the content it belongs to.
 */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 flex flex-col gap-3 bg-ultra px-6 pt-2 pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-ultra before:to-transparent">
      {children}
    </div>
  );
}
