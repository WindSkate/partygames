/** Shared styles of the admin panel: a light work surface in the site's palette. */

const focus = 'outline-none focus-visible:ring-4 focus-visible:ring-radish/60';

export const field = `w-full rounded-xl border-2 border-ink/25 bg-white px-3 py-2 text-ink placeholder:text-ink/35 focus:border-ultra focus:ring-4 focus:ring-ultra/20 focus:outline-none aria-invalid:border-radish`;

export const primaryButton = `rounded-full border-[3px] border-ink bg-butter px-5 py-2 font-display text-sm font-bold text-ink shadow-[0_3px_0_var(--color-ink)] active:translate-y-0.5 active:shadow-[0_1px_0_var(--color-ink)] disabled:opacity-50 disabled:active:translate-y-0 ${focus}`;

export const secondaryButton = `rounded-full border-2 border-ink/30 bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-ink disabled:opacity-50 ${focus}`;

export const dangerButton = `rounded-full border-2 border-radish/60 bg-white px-4 py-2 text-sm font-semibold text-radish hover:border-radish hover:bg-radish hover:text-white disabled:opacity-50 ${focus}`;

export const iconButton = `inline-flex size-9 items-center justify-center rounded-full border-2 border-transparent text-lg text-ink/70 hover:border-ink/30 hover:text-ink disabled:opacity-30 disabled:hover:border-transparent ${focus}`;

export const card = 'rounded-2xl border-2 border-ink/15 bg-white p-5 shadow-sm shadow-ink/10';
