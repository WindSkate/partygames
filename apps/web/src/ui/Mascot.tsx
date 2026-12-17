import { useEffect, useRef } from 'react';
import { sampleBeat } from '../audio/beatClock.ts';
import { screenAudio } from '../audio/engine.ts';
import {
  REACTION_SECONDS,
  mascotPose,
  stillPose,
  type MascotMode,
  type MascotPose,
  type MascotReaction,
} from './mascotPose.ts';

/** Parts moved every frame. */
type Part =
  | 'shadow'
  | 'figure'
  | 'legLeft'
  | 'legRight'
  | 'body'
  | 'armLeft'
  | 'armRight'
  | 'eyesOpen'
  | 'pupils'
  | 'eyesHappy'
  | 'mouth'
  | 'tongue';

/** Feet rest on this line of the 400×460 drawing; the body squashes around its bottom. */
const GROUND = 440;
const BODY_BOTTOM = 385;
const EYE_LINE = 195;

/** How fast each value follows its target (per second); blinking is not eased. */
const EASE = { fast: 22, soft: 10 };

export interface MascotProps {
  className?: string;
  /**
   * `auto` dances to the screen's music, listens while a sound of its own plays
   * and rests in silence. `cheer` celebrates (results). `idle` never dances.
   */
  mood?: 'auto' | 'cheer' | 'idle';
  /** A gesture to play once; change `id` to play it again. */
  reaction?: { type: MascotReaction; id: string | number } | null;
}

/**
 * The freepotato mascot, alive: breathes, blinks and looks around, dances in
 * time with the music, cups an ear while a question's sound plays, waves and
 * cheers. Drawn as SVG and moved with transforms only, so it stays cheap on a
 * TV. Reduced motion keeps it still, blinking.
 */
export function Mascot({ className, mood = 'auto', reaction = null }: MascotProps) {
  const svg = useRef<SVGSVGElement>(null);
  const moodRef = useRef(mood);
  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);
  const active = useRef<{ type: MascotReaction; startedAt: number } | null>(null);
  const reactionId = useRef(reaction?.id);

  // A new reaction id starts the gesture; the one present on mount does not.
  useEffect(() => {
    if (!reaction || reaction.id === reactionId.current) return;
    reactionId.current = reaction.id;
    active.current = { type: reaction.type, startedAt: performance.now() / 1000 };
  }, [reaction]);

  useEffect(() => {
    const parts: Partial<Record<Part, SVGElement>> = {};
    for (const element of svg.current?.querySelectorAll<SVGElement>('[data-part]') ?? []) {
      parts[element.dataset.part as Part] = element;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pose: MascotPose | null = null;
    let last = performance.now();
    let frame = 0;

    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      const time = now / 1000;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      let target: MascotPose;
      if (reduced.matches) {
        target = stillPose(time);
      } else {
        const beat = sampleBeat(now);
        const gesture = active.current;
        const age = gesture ? time - gesture.startedAt : 0;
        if (gesture && age > REACTION_SECONDS[gesture.type]) active.current = null;
        const mode: MascotMode =
          moodRef.current === 'cheer'
            ? 'cheer'
            : moodRef.current === 'idle'
              ? 'idle'
              : screenAudio.getSnapshot().ducked
                ? 'listen'
                : beat.active && screenAudio.musicClock()
                  ? 'dance'
                  : 'idle';
        target = mascotPose(mode, time, beat, active.current?.type ?? null, age);
      }

      if (!pose) pose = { ...target };
      const fast = 1 - Math.exp(-dt * EASE.fast);
      const soft = 1 - Math.exp(-dt * EASE.soft);
      for (const key of Object.keys(target) as (keyof MascotPose)[]) {
        if (key === 'blink') pose.blink = target.blink;
        else {
          const rate = key === 'happy' || key === 'open' || key === 'lean' ? soft : fast;
          pose[key] += (target[key] - pose[key]) * rate;
        }
      }
      apply(parts, pose);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <svg
      ref={svg}
      viewBox="0 0 400 460"
      className={className}
      aria-hidden="true"
      overflow="visible"
    >
      <ellipse
        data-part="shadow"
        cx="200"
        cy={GROUND + 4}
        rx="105"
        ry="12"
        className="fill-ink"
        opacity="0.3"
      />
      <g data-part="figure">
        <g data-part="legLeft">
          <path
            d="M0 0 L-4 52"
            className="stroke-spud-dark"
            strokeWidth="20"
            strokeLinecap="round"
          />
          <ellipse cx="-10" cy="62" rx="25" ry="13" className="fill-spud-dark" />
        </g>
        <g data-part="legRight">
          <path
            d="M0 0 L4 52"
            className="stroke-spud-dark"
            strokeWidth="20"
            strokeLinecap="round"
          />
          <ellipse cx="10" cy="62" rx="25" ry="13" className="fill-spud-dark" />
        </g>

        <g data-part="body">
          <g data-part="armLeft">
            <Arm side={-1} />
          </g>
          <g data-part="armRight">
            <Arm side={1} />
          </g>

          <path
            d="M200 55C292 49 352 122 348 216C344 312 288 384 199 385C106 386 50 318 52 222C54 126 110 61 200 55Z"
            className="fill-spud"
          />
          <ellipse cx="110" cy="158" rx="10" ry="7" className="fill-spud-dark" />
          <ellipse cx="302" cy="118" rx="8" ry="6" className="fill-spud-dark" />
          <ellipse cx="318" cy="292" rx="11" ry="8" className="fill-spud-dark" />
          <ellipse cx="156" cy="344" rx="8" ry="5" className="fill-spud-dark" />
          <ellipse cx="122" cy="262" rx="25" ry="14" className="fill-radish" opacity="0.5" />
          <ellipse cx="288" cy="256" rx="25" ry="14" className="fill-radish" opacity="0.5" />

          <g data-part="eyesOpen">
            <ellipse cx="160" cy="195" rx="30" ry="36" className="fill-chalk" />
            <ellipse cx="244" cy="190" rx="33" ry="39" className="fill-chalk" />
            <g data-part="pupils">
              <circle cx="164" cy="200" r="16" className="fill-ink" />
              <circle cx="248" cy="195" r="17" className="fill-ink" />
              <circle cx="170" cy="192" r="5" className="fill-chalk" />
              <circle cx="255" cy="186" r="5.5" className="fill-chalk" />
            </g>
          </g>
          <g data-part="eyesHappy" opacity="0">
            <path
              d="M134 202Q160 174 186 202M216 197Q244 167 272 197"
              className="stroke-ink"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          <path
            data-part="mouth"
            d={mouthPath(0)}
            className="fill-ink stroke-ink"
            strokeWidth="9"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <ellipse
            data-part="tongue"
            cx="203"
            cy="281"
            rx="11"
            ry="5"
            className="fill-radish"
            opacity="0"
          />
        </g>
      </g>
    </svg>
  );
}

/** A stubby arm hanging from the shoulder (the group's origin), with a round hand. */
function Arm({ side }: { side: -1 | 1 }) {
  return (
    <>
      <path
        d={`M0 0Q${String(6 * side)} 40 0 74`}
        className="stroke-spud-dark"
        strokeWidth="18"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="0" cy="84" r="17" className="fill-spud stroke-spud-dark" strokeWidth="6" />
    </>
  );
}

/**
 * The mouth is one shape: closed it is the smile line (both edges on the same
 * curve), opening it lifts the top edge a little and drops the bottom one.
 */
function mouthPath(open: number): string {
  const top = 286 - 18 * open;
  const bottom = 286 + 32 * open;
  return `M180 262Q203 ${top.toFixed(1)} 226 262Q203 ${bottom.toFixed(1)} 180 262Z`;
}

const SHOULDERS = { left: [74, 232], right: [326, 232] } as const;
const HIPS = { left: [166, 362], right: [234, 362] } as const;

function apply(parts: Partial<Record<Part, SVGElement>>, pose: MascotPose): void {
  const set = (part: Part, attribute: string, value: string) =>
    parts[part]?.setAttribute(attribute, value);
  const n = (value: number) => value.toFixed(2);

  const height = Math.min(1, Math.max(0, -pose.lift / 40));
  set(
    'shadow',
    'transform',
    `translate(200 ${GROUND + 4}) scale(${n(1 - 0.3 * height)} 1) translate(-200 ${-GROUND - 4})`,
  );
  set('shadow', 'opacity', n(0.3 - 0.12 * height));
  set('figure', 'transform', `rotate(${n(pose.lean)} 200 ${GROUND}) translate(0 ${n(pose.lift)})`);
  set('legLeft', 'transform', `translate(${HIPS.left[0]} ${n(HIPS.left[1] + pose.legLeft)})`);
  set('legRight', 'transform', `translate(${HIPS.right[0]} ${n(HIPS.right[1] + pose.legRight)})`);
  set(
    'body',
    'transform',
    `translate(200 ${BODY_BOTTOM}) scale(${n(pose.scaleX)} ${n(pose.scaleY)}) translate(-200 ${-BODY_BOTTOM})`,
  );
  set(
    'armLeft',
    'transform',
    `translate(${SHOULDERS.left[0]} ${SHOULDERS.left[1]}) rotate(${n(pose.armLeft)})`,
  );
  set(
    'armRight',
    'transform',
    `translate(${SHOULDERS.right[0]} ${SHOULDERS.right[1]}) rotate(${n(pose.armRight)})`,
  );
  const openness = Math.max(0.08, 1 - pose.blink * 0.92);
  set(
    'eyesOpen',
    'transform',
    `translate(0 ${EYE_LINE}) scale(1 ${n(openness)}) translate(0 ${-EYE_LINE})`,
  );
  set('eyesOpen', 'opacity', n(1 - pose.happy));
  set('eyesHappy', 'opacity', n(pose.happy));
  set('pupils', 'transform', `translate(${n(pose.lookX)} ${n(pose.lookY)})`);
  set('mouth', 'd', mouthPath(pose.open));
  // The tongue shows only once the mouth is open wide enough to hold it.
  set('tongue', 'opacity', n(Math.min(1, Math.max(0, (pose.open - 0.6) / 0.3))));
}
