import { useEffect, useId, useRef } from 'react';
import { isPowerMove } from './choreography.ts';
import { liveDance, type DanceSource } from './danceClock.ts';
import {
  POSE_PERIODS,
  REACTION_SECONDS,
  mascotPose,
  stillPose,
  wrapAngle,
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
  | 'armLeftLine'
  | 'armLeftHand'
  | 'armRightLine'
  | 'armRightHand'
  | 'front'
  | 'back'
  | 'eyesOpen'
  | 'pupils'
  | 'eyesHappy'
  | 'brows'
  | 'mouth'
  | 'tongue';

/** Feet rest on this line of the 400×460 drawing; the body squashes around its bottom. */
const GROUND = 440;
const BODY_BOTTOM = 385;
const EYE_LINE = 195;
/** The figure rolls (upside down for a headspin) around its middle. */
const ROLL_CENTER = [200, 245] as const;
const OUTLINE =
  'M200 55C292 49 352 122 348 216C344 312 288 384 199 385C106 386 50 318 52 222C54 126 110 61 200 55Z';
/** How far the face slides sideways while the mascot turns around. */
const FACE_RADIUS = 120;
/** A nod slides the face down by this much and squeezes it around its middle, as if tipped forward. */
const NOD = { drop: 16, squeeze: 0.08, center: 230 } as const;

/** Mouth movement while speaking: how wide it opens and how fast (radians per second). */
const TALK = { open: 0.45, rate: 2 * Math.PI * 5.5 } as const;

/** How fast each value follows its target (per second); blinking is not eased. */
const EASE = { fast: 22, soft: 10 };

export interface MascotProps {
  className?: string;
  /**
   * `auto` dances to the screen's music, listens while a sound of its own plays
   * and rests in silence. `sit` sits on the floor and nods to the music (the
   * lobby). `cheer` celebrates (results). `idle` never dances. `read` holds a
   * newspaper and reads it (aloud with `speaking`).
   */
  mood?: 'auto' | 'sit' | 'cheer' | 'idle' | 'read';
  /** A gesture to play once; change `id` to play it again. */
  reaction?: { type: MascotReaction; id: string | number } | null;
  /**
   * `all` includes the rare power moves on the floor (headspin, backspin);
   * `calm` keeps to its feet, for a small mascot squeezed next to text.
   */
  moves?: 'all' | 'calm';
  /** The music to follow; the screen's own by default (the dev preview passes a metronome). */
  source?: DanceSource;
  /** Saying something (the lobby's phrases): the mouth moves. */
  speaking?: boolean;
}

/**
 * The freepotato mascot, alive: breathes, blinks and looks around, dances in
 * time with the music (now and then a flourish, once a track a headspin or a
 * backspin, gabber to fast music), cups an ear while a question's sound
 * plays, waves and cheers. Drawn as SVG and moved with transforms only, so it
 * stays cheap on a TV. Reduced motion keeps it still, blinking.
 */
export function Mascot({
  className,
  mood = 'auto',
  reaction = null,
  moves = 'all',
  source = liveDance,
  speaking = false,
}: MascotProps) {
  const svg = useRef<SVGSVGElement>(null);
  // useId() has characters that do not belong in a url(#…) reference.
  const outline = `mascot-outline-${useId().replace(/[^\w-]/g, '')}`;
  const settings = useRef({ mood, moves, source, speaking });
  useEffect(() => {
    settings.current = { mood, moves, source, speaking };
  }, [mood, moves, source, speaking]);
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
    const arrange = layering(parts);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pose: MascotPose | null = null;
    // 0 … 1: how much the mouth is moving to speak, eased so it starts and stops softly.
    let talking = 0;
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
        const { mood: currentMood, moves: allowed, source: dance } = settings.current;
        const { beat, plan, music, ducked } = dance(now);
        const gesture = active.current;
        const age = gesture ? time - gesture.startedAt : 0;
        if (gesture && age > REACTION_SECONDS[gesture.type]) active.current = null;
        const mode: MascotMode =
          currentMood === 'cheer'
            ? 'cheer'
            : currentMood === 'read'
              ? 'read'
              : currentMood === 'idle'
                ? 'idle'
                : currentMood === 'sit'
                  ? beat.active && music && !ducked
                    ? 'sit'
                    : 'sitIdle'
                  : ducked
                    ? 'listen'
                    : beat.active && music
                      ? 'dance'
                      : 'idle';
        const floor = plan.move && isPowerMove(plan.move.kind);
        const ownPlan = allowed === 'calm' && floor ? { ...plan, move: null } : plan;
        target = mascotPose(mode, time, beat, ownPlan, active.current?.type ?? null, age);
      }

      if (!pose) pose = { ...target };
      const fast = 1 - Math.exp(-dt * EASE.fast);
      const soft = 1 - Math.exp(-dt * EASE.soft);
      for (const key of Object.keys(target) as (keyof MascotPose)[]) {
        if (key === 'blink') pose.blink = target.blink;
        else {
          const rate =
            key === 'happy' || key === 'open' || key === 'lean' || key === 'fierce' ? soft : fast;
          const period = POSE_PERIODS[key];
          const delta = target[key] - pose[key];
          pose[key] += (period ? wrapAngle(delta, period) : delta) * rate;
        }
      }
      talking += ((settings.current.speaking ? 1 : 0) - talking) * fast;
      arrange(pose.sit > 0.5);
      // Talking opens and closes the mouth about five times a second, a syllable each.
      const talk = reduced.matches
        ? 0
        : talking * TALK.open * (0.5 - 0.5 * Math.cos(TALK.rate * time));
      apply(parts, talk > 0.001 ? { ...pose, open: Math.max(pose.open, talk) } : pose);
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
            <Arm side={-1} part="armLeft" />
          </g>
          <g data-part="armRight">
            <Arm side={1} part="armRight" />
          </g>

          <path d={OUTLINE} className="fill-spud" />
          {/* Spots and face wrap around the edge instead of sticking out past it. */}
          <clipPath id={outline}>
            <path d={OUTLINE} />
          </clipPath>
          <g clipPath={`url(#${outline})`}>
            {/* The back: only spots, seen while it turns around. */}
            <g data-part="back" opacity="0">
              <ellipse cx="146" cy="128" rx="11" ry="8" className="fill-spud-dark" />
              <ellipse cx="262" cy="176" rx="9" ry="6" className="fill-spud-dark" />
              <ellipse cx="178" cy="250" rx="13" ry="9" className="fill-spud-dark" />
              <ellipse cx="292" cy="300" rx="8" ry="6" className="fill-spud-dark" />
              <ellipse cx="120" cy="320" rx="9" ry="6" className="fill-spud-dark" />
            </g>

            <g data-part="front">
              <ellipse cx="110" cy="158" rx="10" ry="7" className="fill-spud-dark" />
              <ellipse cx="302" cy="118" rx="8" ry="6" className="fill-spud-dark" />
              <ellipse cx="318" cy="292" rx="11" ry="8" className="fill-spud-dark" />
              <ellipse cx="156" cy="344" rx="8" ry="5" className="fill-spud-dark" />
              <ellipse
                cx="122"
                cy="262"
                rx="25"
                ry="14"
                className="fill-spud-cheek"
                opacity="0.5"
              />
              <ellipse
                cx="288"
                cy="256"
                rx="25"
                ry="14"
                className="fill-spud-cheek"
                opacity="0.5"
              />

              <g data-part="eyesOpen">
                <ellipse cx="160" cy="195" rx="30" ry="36" className="fill-chalk" />
                <ellipse cx="244" cy="190" rx="33" ry="39" className="fill-chalk" />
                <g data-part="pupils">
                  <circle cx="164" cy="200" r="16" className="fill-spud-ink" />
                  <circle cx="248" cy="195" r="17" className="fill-spud-ink" />
                  <circle cx="170" cy="192" r="5" className="fill-chalk" />
                  <circle cx="255" cy="186" r="5.5" className="fill-chalk" />
                </g>
              </g>
              <g data-part="eyesHappy" opacity="0">
                <path
                  d="M134 202Q160 174 186 202M216 197Q244 167 272 197"
                  className="stroke-spud-ink"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>
              {/* Frowning brows, inner ends down. */}
              <g data-part="brows" opacity="0">
                <path
                  d="M128 146L186 164M218 158L276 136"
                  className="stroke-spud-ink"
                  strokeWidth="11"
                  strokeLinecap="round"
                />
              </g>

              <path
                data-part="mouth"
                d={mouthPath(0)}
                className="fill-spud-ink stroke-spud-ink"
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
                className="fill-spud-cheek"
                opacity="0"
              />
            </g>
          </g>
          {mood === 'read' && <Newspaper />}
        </g>
      </g>
    </svg>
  );
}

/**
 * The paper held below the face, so the mouth shows while it reads aloud; the
 * hands at its top corners are drawn with it (the arms reach in behind the body).
 */
function Newspaper() {
  return (
    <g transform="rotate(-3 200 350)">
      <rect
        x="84"
        y="302"
        width="232"
        height="118"
        rx="5"
        className="fill-chalk stroke-ink"
        strokeWidth="6"
      />
      <line
        x1="200"
        y1="306"
        x2="200"
        y2="416"
        className="stroke-ink"
        strokeWidth="2"
        opacity="0.35"
      />
      <rect x="102" y="318" width="82" height="13" rx="3" className="fill-ink" />
      <rect x="102" y="340" width="56" height="7" rx="3.5" className="fill-radish" />
      {[356, 370, 384, 398].map((y) => (
        <g key={y} className="fill-ink" opacity="0.4">
          <rect x="102" y={y} width="82" height="6" rx="3" />
          <rect x="216" y={y - 34} width="82" height="6" rx="3" />
        </g>
      ))}
      <rect x="216" y="318" width="82" height="13" rx="3" className="fill-ink" />
      <circle cx="98" cy="318" r="17" className="fill-spud stroke-spud-dark" strokeWidth="6" />
      <circle cx="302" cy="318" r="17" className="fill-spud stroke-spud-dark" strokeWidth="6" />
    </g>
  );
}

/** A stubby arm hanging from the shoulder (the group's origin), with a round hand. */
function Arm({ side, part }: { side: -1 | 1; part: 'armLeft' | 'armRight' }) {
  return (
    <>
      <path
        data-part={`${part}Line`}
        d={armPath(side, 1)}
        className="stroke-spud-dark"
        strokeWidth="18"
        strokeLinecap="round"
        fill="none"
      />
      <circle
        data-part={`${part}Hand`}
        cx="0"
        cy={handY(1)}
        r="17"
        className="fill-spud stroke-spud-dark"
        strokeWidth="6"
      />
    </>
  );
}

/** The arm's line at `reach` of its full length (a shorter arm reads as bent, the fist tucked in). */
function armPath(side: -1 | 1, reach: number): string {
  return `M0 0Q${(6 * side * reach).toFixed(1)} ${(40 * reach).toFixed(1)} 0 ${(74 * reach).toFixed(1)}`;
}

const handY = (reach: number) => (74 * reach + 10).toFixed(1);

/**
 * The mouth is one shape: closed it is a gentle smile line (both edges on the
 * same curve), opening it lifts the top edge a little and drops the bottom one.
 */
function mouthPath(open: number): string {
  const top = 278 - 10 * open;
  const bottom = 278 + 40 * open;
  return `M182 266Q203 ${top.toFixed(1)} 224 266Q203 ${bottom.toFixed(1)} 182 266Z`;
}

const SHOULDERS = { y: 232, half: 126 } as const;
const HIPS = { y: 362, half: 34 } as const;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const degrees = (radians: number) => (radians * 180) / Math.PI;

/**
 * A limb swung `angle` degrees in the body's plane, as seen once the body has
 * turned so that its front faces us by `facing` (cos of the turn): the
 * sideways part shrinks and flips, the up-down part stays.
 */
function projected(angle: number, facing: number): number {
  const radians = (angle * Math.PI) / 180;
  return degrees(Math.atan2(Math.sin(radians) * facing, Math.cos(radians)));
}

/**
 * Returns a function that puts the parts in drawing order: standing, the legs
 * and arms are behind the body; sitting side-on, the legs and the near arm
 * (propping it up) come in front. Touches the DOM only on a change.
 */
function layering(parts: Partial<Record<Part, SVGElement>>): (sitting: boolean) => void {
  const { figure, body, armRight } = parts;
  const legs = [parts.legLeft, parts.legRight];
  const armRest = armRight?.nextSibling ?? null;
  let current = false;
  return (sitting) => {
    if (sitting === current || !figure || !body || !armRight) return;
    current = sitting;
    for (const leg of legs) {
      if (!leg) continue;
      if (sitting) figure.append(leg);
      else figure.insertBefore(leg, body);
    }
    if (sitting) body.append(armRight);
    else body.insertBefore(armRight, armRest);
  };
}

function apply(parts: Partial<Record<Part, SVGElement>>, pose: MascotPose): void {
  const set = (part: Part, attribute: string, value: string) =>
    parts[part]?.setAttribute(attribute, value);
  const n = (value: number) => value.toFixed(2);

  // Turning around: the front faces us by `facing` (1 front, -1 back), slid by `side`.
  const yaw = 2 * Math.PI * pose.turn;
  const facing = Math.cos(yaw);
  const side = Math.sin(yaw);

  const height = Math.min(1, Math.max(0, -pose.lift / 40));
  set(
    'shadow',
    'transform',
    `translate(200 ${GROUND + 4}) scale(${n(1 - 0.3 * height)} 1) translate(-200 ${-GROUND - 4})`,
  );
  set('shadow', 'opacity', n(0.3 - 0.12 * height));
  set(
    'figure',
    'transform',
    `rotate(${n(pose.lean)} 200 ${GROUND}) translate(0 ${n(pose.lift)}) ` +
      `rotate(${n(pose.roll)} ${ROLL_CENTER[0]} ${ROLL_CENTER[1]})`,
  );
  set(
    'legLeft',
    'transform',
    `translate(${n(200 - HIPS.half * facing)} ${n(HIPS.y + pose.legLeft)}) rotate(${n(projected(pose.kickLeft, facing))})`,
  );
  set(
    'legRight',
    'transform',
    `translate(${n(200 + HIPS.half * facing)} ${n(HIPS.y + pose.legRight)}) rotate(${n(projected(-pose.kickRight, facing))})`,
  );
  // Seen from the side a potato is a little narrower.
  const width = pose.scaleX * (0.9 + 0.1 * Math.abs(facing));
  set(
    'body',
    'transform',
    `translate(200 ${BODY_BOTTOM}) scale(${n(width)} ${n(pose.scaleY)}) translate(-200 ${-BODY_BOTTOM})`,
  );
  set(
    'armLeft',
    'transform',
    `translate(${n(200 - SHOULDERS.half * facing)} ${SHOULDERS.y}) rotate(${n(projected(pose.armLeft, facing))})`,
  );
  set(
    'armRight',
    'transform',
    `translate(${n(200 + SHOULDERS.half * facing)} ${SHOULDERS.y}) rotate(${n(projected(pose.armRight, facing))})`,
  );
  set('armLeftLine', 'd', armPath(-1, pose.reach));
  set('armRightLine', 'd', armPath(1, pose.reach));
  set('armLeftHand', 'cy', handY(pose.reach));
  set('armRightHand', 'cy', handY(pose.reach));
  // Each surface slides toward the edge and narrows as it turns away, and fades out behind.
  const surface = (part: Part, toward: number, across: number, nod: number) => {
    set(
      part,
      'transform',
      `translate(${n(200 + FACE_RADIUS * across)} ${n(NOD.center + NOD.drop * nod)}) ` +
        `scale(${n(toward)} ${n(1 - NOD.squeeze * nod)}) translate(-200 ${-NOD.center})`,
    );
    set(part, 'opacity', n(clamp01((toward - 0.05) * 4)));
  };
  surface('front', facing, side, pose.nod);
  surface('back', -facing, -side, 0);

  const openness = Math.max(0.08, (1 - pose.blink * 0.92) * (1 - 0.38 * pose.fierce));
  set(
    'eyesOpen',
    'transform',
    `translate(0 ${EYE_LINE}) scale(1 ${n(openness)}) translate(0 ${-EYE_LINE})`,
  );
  set('eyesOpen', 'opacity', n(1 - pose.happy));
  set('eyesHappy', 'opacity', n(pose.happy));
  set('brows', 'opacity', n(pose.fierce * (1 - pose.happy)));
  set('pupils', 'transform', `translate(${n(pose.lookX)} ${n(pose.lookY)})`);
  set('mouth', 'd', mouthPath(pose.open));
  // The tongue shows only once the mouth is open wide enough to hold it.
  set('tongue', 'opacity', n(Math.min(1, Math.max(0, (pose.open - 0.6) / 0.3))));
}
