import { useLayoutEffect, useRef, useState } from 'react';

/** Font size of the code when it fits; most codes do. */
const FULL_PX = 150;

/**
 * The room code in big display type. Wide letters (W, M) can make it wider
 * than its column, so it shrinks just enough to fit; other codes stay full size.
 */
export function RoomCode({ code, className = '' }: { code: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(FULL_PX);

  useLayoutEffect(() => {
    const fit = () => {
      const column = box.current;
      const word = text.current;
      if (!column || !word) return;
      // Layout sizes, not screen ones: ScaledStage's transform does not affect
      // them. Width scales with the font size, so measure at the current size
      // and work out the full-size width from it.
      const current = parseFloat(getComputedStyle(word).fontSize) || FULL_PX;
      const fullWidth = (word.offsetWidth / current) * FULL_PX;
      setSize(Math.min(FULL_PX, Math.floor((FULL_PX * column.clientWidth) / fullWidth)));
    };
    fit();
    // The display font may still be loading; measure again once it is in.
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) fit();
    });
    return () => {
      active = false;
    };
  }, [code]);

  return (
    <div ref={box} className={className} data-testid="room-code">
      <span
        ref={text}
        className="inline-block font-display leading-none font-extrabold tracking-[0.08em] whitespace-nowrap text-butter"
        style={{ fontSize: size }}
      >
        {code}
      </span>
    </div>
  );
}
