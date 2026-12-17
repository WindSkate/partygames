import { useEffect } from 'react';
import { screenAudio } from '../audio/engine.ts';
import { useScreenAudio } from '../audio/useScreenAudio.ts';

const STEP = 0.1;

const percent = (level: number) => `${String(Math.round(level * 100))}%`;

/**
 * Sound settings in the screen's control panel (outside the scaled canvas,
 * next to the scale controls). `M` toggles mute.
 */
export function SoundControls({ buttonClass }: { buttonClass: string }) {
  const audio = useScreenAudio();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      // `ь` is the same key on a Russian layout.
      if (event.key === 'm' || event.key === 'M' || event.key === 'ь' || event.key === 'Ь') {
        screenAudio.setMuted(!screenAudio.getSnapshot().muted);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const level = (label: string, value: number, set: (value: number) => void, testId: string) => (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <span className="px-1 text-sm text-white/70">{label}</span>
      <button
        type="button"
        className={buttonClass}
        onClick={() => set(Math.round((value - STEP) * 10) / 10)}
        disabled={value <= 0}
        aria-label={`${label}: тише`}
      >
        −
      </button>
      <span className="w-12 text-center tabular-nums" data-testid={testId}>
        {percent(value)}
      </span>
      <button
        type="button"
        className={buttonClass}
        onClick={() => set(Math.round((value + STEP) * 10) / 10)}
        disabled={value >= 1}
        aria-label={`${label}: громче`}
      >
        +
      </button>
    </div>
  );

  return (
    <div className="flex items-center gap-3 border-r border-white/20 pr-3">
      <button
        type="button"
        className={buttonClass}
        onClick={() => screenAudio.setMuted(!audio.muted)}
        aria-pressed={audio.muted}
      >
        {audio.muted ? 'Звук выкл' : 'Звук вкл'}
      </button>
      {level('Музыка', audio.music, (value) => screenAudio.setMusicVolume(value), 'music-volume')}
      {level(
        'Эффекты',
        audio.effects,
        (value) => screenAudio.setEffectsVolume(value),
        'effects-volume',
      )}
      <span
        className="max-w-56 truncate text-sm text-white/70"
        data-testid="music-track"
        title={audio.track?.title}
      >
        {audio.track ? `♪ ${audio.track.title}` : ''}
      </span>
    </div>
  );
}

/**
 * Shown on the stage while the browser blocks sound (e.g. after a reload of a
 * room page nobody has clicked yet). Any click or remote key press also unlocks.
 */
export function SoundUnlockPrompt() {
  const audio = useScreenAudio();
  if (!audio.blocked || audio.muted) return null;
  return (
    <button
      type="button"
      onClick={() => screenAudio.unlock()}
      className="absolute bottom-[40px] left-[40px] z-10 flex items-center gap-4 rounded-full border-[5px] border-ink bg-butter px-9 py-4 font-display text-[30px] font-bold text-ink shadow-[0_8px_0_var(--color-ink)] outline-none focus-visible:ring-[8px] focus-visible:ring-radish motion-safe:animate-pulse"
    >
      <span aria-hidden="true">♪</span>
      Включить звук
    </button>
  );
}
