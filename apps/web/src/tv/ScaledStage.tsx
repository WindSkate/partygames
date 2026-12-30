import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackdropContext, aimLights, type Backdrop, type Light } from './backdrop.ts';
import { StageBackdrop } from './StageBackdrop.tsx';
import { STAGE_HEIGHT, STAGE_WIDTH, useStageScale, type StageScale } from './useStageScale.ts';

const CONTROLS_HIDE_DELAY_MS = 4000;

/**
 * Renders children on a fixed 1920×1080 canvas scaled to fit the viewport.
 * Lay out everything inside in pixels relative to that canvas. The canvas does
 * not clip: on a wider or taller screen, decoration placed past its edge (the
 * menu's big mascot) carries on into the margins, which share its colour.
 *
 * Whatever is inside may put a picture behind the stage with `useBackdrop`; it
 * fills the margins too.
 *
 * Scale controls: `+` / `-` / `0` keys, or the on-screen panel that appears on
 * pointer movement or any key press (reachable with a TV remote pointer).
 */
export function ScaledStage({
  children,
  controls,
}: {
  children: ReactNode;
  /** Extra controls for the same auto-hiding panel, e.g. sound settings in a room. */
  controls?: (buttonClass: string) => ReactNode;
}) {
  const stage = useStageScale();
  const { increase, decrease, reset } = stage;
  const [controlsVisible, setControlsVisible] = useState(false);
  const [backdrop, setBackdrop] = useState<Backdrop | null>(null);
  /** The last kind shown stays while it fades out. */
  const [kind, setKind] = useState<'lights' | 'page' | null>(null);
  const [lights, setLights] = useState<Light[]>([]);
  const changeBackdrop = useCallback((next: Backdrop | null) => {
    setBackdrop(next);
    if (!next) return;
    const nextKind = next.look.startsWith('lights') ? 'lights' : 'page';
    setKind(nextKind);
    // Every phase finds the lights in new places.
    if (nextKind === 'lights') setLights((before) => aimLights(before, next.target));
  }, []);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const showControls = () => {
      setControlsVisible(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setControlsVisible(false), CONTROLS_HIDE_DELAY_MS);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === '+' || event.key === '=') increase();
      else if (event.key === '-' || event.key === '_') decrease();
      else if (event.key === '0') reset();
      showControls();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointermove', showControls);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', showControls);
      clearTimeout(hideTimer.current);
    };
  }, [increase, decrease, reset]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-ultra">
      {kind && <StageBackdrop look={backdrop?.look} kind={kind} lights={lights} stage={stage} />}
      <div
        data-testid="tv-stage"
        className="absolute top-0 left-0"
        style={{
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `translate(${stage.offsetX}px, ${stage.offsetY}px) scale(${stage.scale})`,
          transformOrigin: '0 0',
        }}
      >
        <BackdropContext value={changeBackdrop}>{children}</BackdropContext>
      </div>
      <ScaleControls stage={stage} visible={controlsVisible} extra={controls} />
    </div>
  );
}

/** Rendered outside the scaled canvas so it stays usable at any scale. */
function ScaleControls({
  stage,
  visible,
  extra,
}: {
  stage: StageScale;
  visible: boolean;
  extra?: (buttonClass: string) => ReactNode;
}) {
  const buttonClass =
    'min-w-10 rounded-md bg-white/15 px-3 py-1.5 text-lg font-semibold hover:bg-white/30 focus:bg-white/30 focus:outline-2 focus:outline-radish disabled:opacity-40';
  return (
    <div
      className={`fixed right-3 bottom-3 flex items-center gap-2 rounded-lg bg-ink/90 p-2 text-white transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-label="Настройки экрана"
    >
      {extra?.(buttonClass)}
      <span className="px-1 text-sm text-white/70">Масштаб</span>
      <button type="button" className={buttonClass} onClick={stage.decrease} aria-label="Уменьшить">
        −
      </button>
      <span className="w-14 text-center tabular-nums" data-testid="tv-scale-value">
        {Math.round(stage.userScale * 100)}%
      </span>
      <button type="button" className={buttonClass} onClick={stage.increase} aria-label="Увеличить">
        +
      </button>
      <button type="button" className={buttonClass} onClick={stage.reset}>
        Сброс
      </button>
    </div>
  );
}
