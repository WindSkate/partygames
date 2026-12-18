/** The freepotato mascot. Pupils glance up-left, toward the page content. */
export function Potato({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 600 500" className={className} aria-hidden="true">
      <path
        d="M300 28C436 18 566 92 578 226C590 356 498 474 326 482C166 490 36 418 26 278C16 140 150 38 300 28Z"
        className="fill-spud"
      />
      <ellipse cx="150" cy="330" rx="16" ry="11" className="fill-spud-dark" />
      <ellipse cx="470" cy="120" rx="12" ry="8" className="fill-spud-dark" />
      <ellipse cx="505" cy="330" rx="18" ry="12" className="fill-spud-dark" />
      <ellipse cx="300" cy="420" rx="11" ry="7" className="fill-spud-dark" />
      <ellipse cx="236" cy="220" rx="40" ry="48" className="fill-chalk" />
      <ellipse cx="364" cy="214" rx="44" ry="52" className="fill-chalk" />
      <circle cx="222" cy="204" r="19" className="fill-spud-ink" />
      <circle cx="348" cy="196" r="21" className="fill-spud-ink" />
      <ellipse cx="190" cy="290" rx="30" ry="16" className="fill-spud-cheek" opacity="0.45" />
      <ellipse cx="420" cy="284" rx="30" ry="16" className="fill-spud-cheek" opacity="0.45" />
      <path
        d="M262 300Q300 336 338 300"
        className="stroke-spud-ink"
        strokeWidth="12"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
