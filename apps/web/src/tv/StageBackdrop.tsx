import type { CSSProperties } from 'react';
import {
  LIGHT_Y,
  PAGES,
  newspaperPage,
  type BackdropLook,
  type Light,
  type PageLook,
} from './backdrop.ts';
import { STAGE_HEIGHT, STAGE_WIDTH, type StageScale } from './useStageScale.ts';

const FADE = 'transition-[opacity,background-color] duration-700 motion-reduce:transition-none';

const LIGHT_COLORS: Partial<Record<BackdropLook, string>> = {
  'lights-calm': 'bg-studio-light/16',
  'lights-bright': 'bg-studio-light/26',
  'lights-correct': 'bg-correct/22',
  'lights-winner': 'bg-butter/30',
};
/** How wide a light opens, soft edges included. */
const BEAM_DEGREES = 22;

/** Older TV browsers know masks only under the prefix. */
function masked(image: string): CSSProperties {
  return { maskImage: image, WebkitMaskImage: image };
}

const BEAM_MASK = masked(
  `conic-gradient(from ${String(180 - BEAM_DEGREES / 2)}deg at 50% 0, transparent 0, black ${String(BEAM_DEGREES * 0.32)}deg ${String(BEAM_DEGREES * 0.68)}deg, transparent ${String(BEAM_DEGREES)}deg)`,
);

const PAGE_MASK = {
  ...masked(`url("data:image/svg+xml,${encodeURIComponent(newspaperPage())}")`),
  maskSize: '100% 100%',
  WebkitMaskSize: '100% 100%',
};
const isPage = (look: BackdropLook | undefined): look is PageLook =>
  look !== undefined && look in PAGES;

/**
 * The picture behind the stage. It fills the whole browser window, not only the
 * 16:9 stage, so a screen of another shape has no seams. Between phases it
 * fades and the lights or the page turn (transforms only, cheap on a TV); the rest of the
 * time nothing in it moves. Without a look it fades out.
 */
export function StageBackdrop({
  look,
  kind,
  lights,
  stage,
}: {
  look: BackdropLook | undefined;
  kind: 'lights' | 'page';
  lights: readonly Light[];
  stage: StageScale;
}) {
  const shown = (on: boolean) => (on ? 'opacity-100' : 'opacity-0');
  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${FADE} ${
        kind === 'lights' ? 'bg-studio' : 'bg-ultra'
      } ${shown(look !== undefined)}`}
      aria-hidden="true"
      data-testid="tv-backdrop"
      data-look={look}
    >
      {kind === 'lights' ? (
        <Lights look={look} lights={lights} stage={stage} />
      ) : (
        <Page look={look} stage={stage} />
      )}
    </div>
  );
}

/** A sheet of newspaper that shifts under the game from phase to phase. */
function Page({ look, stage }: { look: BackdropLook | undefined; stage: StageScale }) {
  const { width, height } = windowSize(stage);
  const { x, y, angle } = isPage(look) ? PAGES[look] : PAGES['page-lobby'];
  // Covers the window at any of the turns and shifts.
  const size = 1.35 * Math.hypot(width, height);
  return (
    <div
      className="absolute top-0 left-0 bg-chalk/6 transition-transform duration-1200 ease-in-out motion-reduce:transition-none"
      style={{
        ...PAGE_MASK,
        width: size,
        height: size,
        transform: `translate(${String((width - size) / 2 + x * width)}px, ${String((height - size) / 2 + y * height)}px) rotate(${String(angle)}deg)`,
      }}
    />
  );
}

function windowSize(stage: StageScale): { width: number; height: number } {
  return {
    width: STAGE_WIDTH * stage.scale + 2 * stage.offsetX,
    height: STAGE_HEIGHT * stage.scale + 2 * stage.offsetY,
  };
}

function Lights({
  look,
  lights,
  stage,
}: {
  look: BackdropLook | undefined;
  lights: readonly Light[];
  stage: StageScale;
}) {
  // Long enough to leave the window at any angle, on a screen of any shape.
  const area = windowSize(stage);
  const length = 1.3 * Math.hypot(area.width, area.height);
  const width = 2 * length * Math.tan(((BEAM_DEGREES / 2) * Math.PI) / 180);
  const color = (look && LIGHT_COLORS[look]) ?? 'bg-studio-light/0';
  return (
    <>
      {/* The studio's floor, lit from above. */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[radial-gradient(ellipse_75%_80%_at_50%_108%,var(--color-studio-floor),transparent)]" />
      {lights.map((light, index) => {
        // On a tall screen the stage's top is in the middle of the window: the lamp
        // slides back along its beam until it hangs out of sight.
        const top = stage.offsetY + LIGHT_Y * stage.scale;
        const y = Math.min(top, LIGHT_Y * stage.scale);
        const back = (top - y) * Math.tan((light.angle * Math.PI) / 180);
        const x = stage.offsetX + light.x * stage.scale + back;
        return (
          <div
            key={index}
            className={`absolute top-0 left-0 origin-top transition-[transform,background-color] duration-1200 ease-in-out motion-reduce:transition-none ${color}`}
            style={{
              ...BEAM_MASK,
              width,
              height: length,
              transform: `translate(${String(x - width / 2)}px, ${String(y)}px) rotate(${String(light.angle)}deg)`,
            }}
          />
        );
      })}
    </>
  );
}
