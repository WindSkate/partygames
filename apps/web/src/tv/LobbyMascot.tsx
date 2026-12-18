import { useMemo } from 'react';
import { MascotLinesSchema } from '@freepotato/protocol';
import { usePolling } from '../lib/usePolling.ts';
import { Mascot } from '../ui/Mascot.tsx';
import { useMascotSpeech, FADE_MS } from './mascotSpeech.ts';

/** Phrases change in the admin panel now and then; a minute is soon enough. */
const LINES_POLL_MS = 60_000;

/**
 * The lobby's mascot: sits looking up at the players, nods to the music,
 * grins when someone joins (or leaves), and now and then says one of the
 * phrases from the admin panel, letter by letter, next to it.
 */
export function LobbyMascot({ reactionId }: { reactionId: string }) {
  const { data } = usePolling<unknown>('/api/mascot/lines', LINES_POLL_MS);
  const lines = useMemo(() => {
    const parsed = MascotLinesSchema.safeParse(data);
    return parsed.success ? parsed.data.lines : [];
  }, [data]);
  const speech = useMascotSpeech(lines);

  return (
    <div className="pointer-events-none absolute right-[56px] bottom-[16px] w-[180px]">
      {speech.text !== null && <Words {...speech} text={speech.text} />}
      <Mascot
        mood="sit"
        speaking={speech.speaking}
        className="w-full"
        reaction={{ type: 'wave', id: reactionId }}
      />
    </div>
  );
}

/**
 * The phrase in a speech bubble up and to the left of the mascot, its tail
 * pointing down at the mascot's face. The lobby has little free room there,
 * so the bubble is opaque and may cover a line of the lobby for a few
 * seconds. Laid out whole from the start (the letters still to come are
 * invisible), so the bubble does not grow as it types.
 */
function Words({ text, shown, leaving }: { text: string; shown: number; leaving: boolean }) {
  const letters = [...text];
  return (
    <div
      className="absolute right-[144px] bottom-[176px] w-max max-w-[520px] transition-opacity ease-out"
      style={{ opacity: leaving ? 0 : 1, transitionDuration: `${String(FADE_MS)}ms` }}
      data-testid="mascot-speech"
    >
      <p className="rounded-[24px] bg-ink px-6 py-3 text-[24px] leading-[1.3] font-semibold text-chalk/90">
        {letters.slice(0, shown).join('')}
        <span className="invisible" aria-hidden="true">
          {letters.slice(shown).join('')}
        </span>
      </p>
      {/* The tail, from the bubble's bottom edge down and right to the mascot. */}
      <svg
        viewBox="0 0 48 44"
        className="absolute right-[6px] -bottom-[34px] w-[48px] fill-ink"
        aria-hidden="true"
      >
        <path d="M0 0H30Q34 24 48 42Q20 34 0 0Z" />
      </svg>
    </div>
  );
}
