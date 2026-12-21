import type { BeatState } from '../audio/beat.ts';
import { isPowerMove, type DancePlan } from './choreography.ts';

/**
 * What the mascot is doing. `dance` follows the music, `listen` is for a
 * question's own sound (the music is faded out), `cheer` jumps with both arms
 * up, `sit` sits on the floor and nods along (`sitIdle` sits still).
 */
export type MascotMode = 'idle' | 'dance' | 'listen' | 'cheer' | 'sit' | 'sitIdle' | 'read';

/** A short gesture on top of the current mode. */
export type MascotReaction = 'wave' | 'cheer';

export const REACTION_SECONDS: Record<MascotReaction, number> = { wave: 2, cheer: 2.4 };

/** Target values for the SVG parts; the component eases toward them every frame. */
export interface MascotPose {
  /** Whole figure: lift in px (negative is up) and lean in degrees around the feet. */
  lift: number;
  lean: number;
  /** Whole figure: rotation in the screen plane around its middle, degrees (180 is upside down). */
  roll: number;
  /** Turn around its own vertical axis, in turns: 0 faces us, 0.5 shows the back. */
  turn: number;
  /** Body squash and stretch around its bottom. */
  scaleX: number;
  scaleY: number;
  /** Arm angles in degrees; 0 hangs straight down, positive swings the left arm out. */
  armLeft: number;
  armRight: number;
  /** Arm length, 1 full … ~0.4 bent with the fist tucked in at the shoulder. */
  reach: number;
  /** Foot lifts in px (negative is up, toward the body). */
  legLeft: number;
  legRight: number;
  /** Leg swings out to the side, degrees (positive is outward for both legs). */
  kickLeft: number;
  kickRight: number;
  /** Pupil offset in px. */
  lookX: number;
  lookY: number;
  /** 0 open … 1 closed. */
  blink: number;
  /** Closed happy eyes (^^) and an open mouth. */
  happy: number;
  open: number;
  /** Frowning brows and narrowed eyes (gabber). */
  fierce: number;
  /** Head nod: 0 level … 1 the face tipped down (the whole potato is its head). */
  nod: number;
  /** Sitting: past 0.5 the legs are drawn in front of the body. */
  sit: number;
}

/** Angles that wrap around: eased and mixed the short way, so a full turn ends where it began. */
export const POSE_PERIODS: Partial<Record<keyof MascotPose, number>> = { roll: 360, turn: 1 };

/** The difference `value` wrapped into [-period/2, period/2). */
export const wrapAngle = (value: number, period: number) =>
  value - period * Math.round(value / period);

/** Blends two poses; wrapping angles take the short way. */
export function mixPose(from: MascotPose, to: MascotPose, amount: number): MascotPose {
  const result = { ...from };
  for (const key of Object.keys(from) as (keyof MascotPose)[]) {
    const period = POSE_PERIODS[key];
    const delta = period ? wrapAngle(to[key] - from[key], period) : to[key] - from[key];
    result[key] = from[key] + delta * amount;
  }
  return result;
}

const TAU = Math.PI * 2;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
};
/** 0 before `from`, 1 after `to`, smooth in between. */
const ramp = (at: number, from: number, to: number) => smooth((at - from) / (to - from));
/** 1 inside a move of `beats`, fading in and out at its ends. */
const envelope = (at: number, beats: number, fadeIn = 0.3, fadeOut = 0.4) =>
  ramp(at, 0, fadeIn) * (1 - ramp(at, beats - fadeOut, beats));

const STILL = {
  roll: 0,
  turn: 0,
  reach: 1,
  kickLeft: 0,
  kickRight: 0,
  fierce: 0,
  nod: 0,
  sit: 0,
} as const;

/** A blink every few seconds, with a quick double blink now and then. */
function blinkAt(time: number): number {
  const cycle = 4.3;
  const at = time % cycle;
  const closed = (start: number) =>
    at >= start && at < start + 0.16 ? Math.sin((Math.PI * (at - start)) / 0.16) : 0;
  const double = Math.floor(time / cycle) % 3 === 2 ? closed(0.32) : 0;
  return Math.max(closed(0), double);
}

/** Slow wandering gaze. */
function gaze(time: number): { lookX: number; lookY: number } {
  return {
    lookX: 7 * Math.sin(time * 0.61) * Math.sin(time * 0.23 + 1.3),
    lookY: 4 * Math.sin(time * 0.47 + 2.1),
  };
}

function idle(time: number): MascotPose {
  const breath = Math.sin((TAU * time) / 3.2);
  return {
    ...STILL,
    lift: 0,
    lean: 1.5 * Math.sin(time * 0.5),
    scaleX: 1 - 0.012 * breath,
    scaleY: 1 + 0.022 * breath,
    armLeft: 22 + 4 * Math.sin(time * 1.1),
    armRight: -22 - 4 * Math.sin(time * 1.1 + 0.6),
    legLeft: 0,
    legRight: 0,
    ...gaze(time),
    blink: blinkAt(time),
    happy: 0,
    open: 0,
  };
}

/** The everyday dance: a sway over two beats, stepping and swinging the arms. */
function groove(time: number, beat: BeatState): MascotPose {
  const k = 0.45 + 0.55 * beat.intensity;
  const phase = beat.phase;
  const swing = Math.sin((TAU * beat.beat) / 2);
  const hit = Math.exp(-phase * 7);
  const up = Math.sin(Math.PI * phase);
  const wiggle = 10 * Math.sin(TAU * phase * 2);
  return {
    ...STILL,
    lift: -24 * k * up,
    lean: 7 * k * swing,
    scaleX: 1 + 0.08 * k * hit - 0.02 * k * up,
    scaleY: 1 - 0.09 * k * hit + 0.04 * k * up,
    armLeft: 30 + k * 100 * (0.5 + 0.5 * swing) + wiggle * 0.5,
    armRight: -30 - k * 100 * (0.5 - 0.5 * swing) - wiggle * 0.5,
    legLeft: -16 * k * Math.max(0, swing),
    legRight: -16 * k * Math.max(0, -swing),
    lookX: 5 * swing,
    lookY: -3,
    blink: blinkAt(time),
    happy: 0,
    open: 0.35 * hit,
  };
}

/** A bar with both hands up and a big grin. `at` is beats into the move. */
function handsUp(time: number, beat: BeatState, at: number): MascotPose {
  const base = groove(time, beat);
  const swing = Math.sin((TAU * beat.beat) / 2);
  const wiggle = 10 * Math.sin(TAU * beat.phase * 2);
  const party: MascotPose = {
    ...base,
    armLeft: 140 + 22 * swing + wiggle,
    armRight: -140 + 22 * swing - wiggle,
    blink: 0,
    happy: 1,
    open: 1,
  };
  return mixPose(base, party, envelope(at, 4));
}

/** A crouch, a hop with a full turn on the spot, and arms up on landing. */
function spin(time: number, beat: BeatState, at: number): MascotPose {
  const base = groove(time, beat);
  const turning = clamp01((at - 1) / 1.5);
  const air = Math.sin(Math.PI * turning);
  const crouch = ramp(at, 0.4, 1) * (1 - ramp(at, 1, 1.25));
  const landed = ramp(at, 2.5, 2.8);
  const move: MascotPose = {
    ...base,
    lift: -34 * air + 10 * crouch,
    lean: 0,
    turn: smooth(turning),
    scaleX: 1 + 0.09 * crouch,
    scaleY: 1 - 0.11 * crouch + 0.05 * air,
    armLeft: 95 + 55 * landed,
    armRight: -95 - 55 * landed,
    legLeft: -12 * air,
    legRight: -12 * air,
    lookX: 0,
    lookY: -3,
    blink: 0,
    happy: landed,
    open: 0.4 + 0.5 * landed,
  };
  return mixPose(base, move, envelope(at, 4, 0.6, 0.6));
}

/**
 * 16 beats: drops onto its head, spins with the legs in a V, freezes on the
 * downbeat and flips back onto its feet.
 */
function headspin(time: number, beat: BeatState, at: number): MascotPose {
  const base = groove(time, beat);
  const crouch = ramp(at, 0, 0.5) * (1 - ramp(at, 0.5, 1.2));
  const down = ramp(at, 0.4, 2);
  const spinning = ramp(at, 2, 2.6) * (1 - ramp(at, 11.4, 12));
  const freeze = ramp(at, 12, 12.25) * (1 - ramp(at, 14, 14.6));
  const flip = ramp(at, 14, 15.4);
  const hop = Math.sin(Math.PI * clamp01((at - 14) / 1.4));
  const settle = Math.exp(-Math.max(0, at - 12) * 6) * (at >= 12 ? 1 : 0);
  const scissor = 8 * Math.sin(TAU * at);
  const move: MascotPose = {
    ...STILL,
    lift: 12 * crouch - 34 * hop,
    lean: 0,
    roll: 180 * down + 180 * flip + 4 * spinning * Math.sin(Math.PI * at),
    turn: 6 * smooth((at - 2) / 10),
    scaleX: 1 + 0.08 * crouch + 0.06 * settle,
    scaleY: 1 - 0.1 * crouch - 0.07 * settle,
    armLeft: 40 + 112 * down * (1 - flip) + 20 * flip,
    armRight: -40 - 112 * down * (1 - flip) - 20 * flip,
    legLeft: -24 * freeze,
    legRight: 0,
    kickLeft: (34 + scissor) * spinning + 58 * freeze,
    kickRight: (34 - scissor) * spinning - 12 * freeze,
    lookX: 0,
    lookY: 0,
    blink: 0,
    happy: Math.max(freeze, flip),
    open: 0.45 * spinning + 0.8 * Math.max(freeze, flip),
  };
  return mixPose(base, move, envelope(at, 16, 0.3, 0.6));
}

/**
 * 16 beats: gets down, spins like a wheel on its back with the legs tucked
 * and scissoring, freezes lying on its side with a hand up, and pops back up.
 */
function backspin(time: number, beat: BeatState, at: number): MascotPose {
  const base = groove(time, beat);
  const down = ramp(at, 0.2, 1.6) * (1 - ramp(at, 14, 15));
  const spinning = ramp(at, 1.6, 2.2) * (1 - ramp(at, 11.4, 12));
  const freeze = ramp(at, 12, 12.25) * (1 - ramp(at, 14, 14.6));
  const up = ramp(at, 14, 15.4);
  const hop = Math.sin(Math.PI * clamp01((at - 14.2) / 1.3));
  const scissor = 16 * Math.sin(TAU * at);
  const move: MascotPose = {
    ...STILL,
    lift: 30 * down - 30 * hop,
    lean: 0,
    roll: -(4 * 360 + 90) * smooth((at - 1.6) / 10.4) + 90 * up,
    turn: 0,
    scaleX: 1 + 0.06 * down,
    scaleY: 1 - 0.12 * down,
    armLeft: 30 + (40 + 20 * Math.sin(TAU * at * 0.5)) * spinning + 60 * freeze,
    armRight: -30 - (40 + 20 * Math.sin(TAU * at * 0.5)) * spinning - 65 * freeze,
    legLeft: -38 * down,
    legRight: -38 * down,
    kickLeft: (36 + scissor) * spinning + 70 * freeze,
    kickRight: (36 - scissor) * spinning - 20 * freeze,
    lookX: 0,
    lookY: 0,
    blink: 0,
    happy: Math.max(freeze, up),
    open: 0.5 * spinning + 0.8 * Math.max(freeze, up),
  };
  return mixPose(base, move, envelope(at, 16, 0.3, 0.6));
}

/**
 * Gabber (hakken): stomps a foot on every beat, fists tucked in at the
 * shoulders that punch straight down with each stomp, frowning. `pump`
 * (0..1) throws both fists up instead.
 */
function gabber(time: number, beat: BeatState, pump: number): MascotPose {
  const k = 0.5 + 0.5 * beat.intensity;
  const phase = beat.phase;
  const side = Math.floor(beat.beat) % 2 === 0 ? 1 : -1;
  const hit = Math.exp(-phase * 9);
  const up = Math.sin(Math.PI * phase);
  // Tucked: bent, fists out to the sides at shoulder height. A stomp straightens them down.
  const tucked = 64 + 6 * up;
  const down = 24;
  const punch = Math.exp(-phase * 6);
  const angle = tucked + (down - tucked) * punch;
  const reach = 0.4 + 0.6 * punch;
  const fistUp = 140 + 22 * hit;
  return {
    ...STILL,
    lift: -12 * k * up + 3 * hit,
    lean: 4 * k * side,
    scaleX: 1 + 0.1 * k * hit,
    scaleY: 1 - 0.12 * k * hit + 0.03 * up,
    armLeft: angle * (1 - pump) + fistUp * pump,
    armRight: -(angle * (1 - pump) + fistUp * pump),
    reach: reach * (1 - pump) + pump,
    legLeft: side > 0 ? -24 * k * up : 0,
    legRight: side < 0 ? -24 * k * up : 0,
    kickLeft: side > 0 ? 16 * up : -4,
    kickRight: side < 0 ? 16 * up : -4,
    lookX: 0,
    lookY: 4,
    blink: blinkAt(time),
    happy: 0,
    open: 0.12 + 0.4 * k * hit + 0.3 * pump,
    fierce: 1,
  };
}

function dance(time: number, beat: BeatState, plan: DancePlan | null): MascotPose {
  const move = plan?.move ?? null;
  const at = move ? beat.beat - move.start : 0;
  if (plan?.style === 'gabber') {
    return gabber(time, beat, move?.kind === 'pump' ? envelope(at, move.beats) : 0);
  }
  if (!move || at < 0) return groove(time, beat);
  switch (move.kind) {
    case 'handsUp':
      return handsUp(time, beat, at);
    case 'spin':
      return spin(time, beat, at);
    case 'headspin':
      return headspin(time, beat, at);
    case 'backspin':
      return backspin(time, beat, at);
    case 'pump':
      return groove(time, beat);
  }
}

function listen(time: number, beat: BeatState): MascotPose {
  const nod = beat.active ? Math.sin(TAU * beat.phase) * (0.4 + 0.6 * beat.intensity) : 0;
  return {
    ...STILL,
    lift: -2 * nod,
    lean: -9 + 2 * nod,
    scaleX: 1,
    scaleY: 1 + 0.01 * Math.sin(time * 2),
    armLeft: 20,
    // A hand cupped at the ear.
    armRight: -162 + 4 * Math.sin(time * 3),
    legLeft: 0,
    legRight: 0,
    lookX: 7,
    lookY: -6,
    blink: blinkAt(time),
    happy: 0,
    open: 0.25,
  };
}

/** Sitting, the mascot turns this far (in turns) to show its side: toward the left, into the screen. */
const SIT_TURN = -0.08;

/**
 * Sitting on the floor side-on, leaning back on a hand behind it, legs
 * stretched out forward along the floor, looking up (at the lobby's player
 * list). With music it nods on every beat and kicks a leg up, one leg a beat.
 * The body and the propping arm stay put, so only the face nods.
 */
function sit(time: number, beat: BeatState, grooving: boolean): MascotPose {
  const breath = Math.sin((TAU * time) / 3.2);
  const k = grooving ? 0.5 + 0.5 * beat.intensity : 0;
  // Down on the beat, back up by the next one.
  const nod = k * (0.5 + 0.5 * Math.cos(TAU * beat.phase));
  // A quick kick up right after the beat, dropping back by the next one.
  const kick = k * Math.sin(Math.PI * Math.min(1, beat.phase * 1.6)) * Math.exp(-beat.phase * 1.5);
  const first = Math.floor(beat.beat) % 2 === 0;
  // Forward is to the left: positive left limbs and negative right ones point that way.
  return {
    ...STILL,
    lift: 40,
    // Leaning back, away from the face.
    lean: 10,
    turn: SIT_TURN,
    scaleX: 1 - 0.006 * breath,
    scaleY: 0.97 + 0.008 * breath,
    // The near arm (its own left) reaches back and down, long enough to prop it
    // up on the floor; the far one is tucked away behind the body.
    armLeft: -60,
    armRight: -44,
    reach: 2.1,
    legLeft: 18,
    legRight: 18,
    kickLeft: 80 + (first ? 32 * kick : 0),
    kickRight: -80 - (first ? 0 : 32 * kick),
    // Up and forward, wandering a little.
    lookX: -6 + 2 * Math.sin(time * 0.61) * Math.sin(time * 0.23 + 1.3),
    lookY: -9 + 1.5 * Math.sin(time * 0.47 + 2.1) + 2 * nod,
    blink: blinkAt(time),
    happy: 0,
    open: 0.12 * nod,
    nod,
    sit: 1,
  };
}

function cheer(time: number, beat: BeatState): MascotPose {
  const phase = beat.active ? beat.phase : (time * 1.7) % 1;
  const up = Math.sin(Math.PI * phase);
  const flap = Math.sin(time * 13);
  return {
    ...STILL,
    lift: -38 * up,
    lean: 4 * Math.sin(time * 3),
    scaleX: 1 + 0.07 * Math.exp(-phase * 7) - 0.03 * up,
    scaleY: 1 - 0.08 * Math.exp(-phase * 7) + 0.06 * up,
    armLeft: 148 + 14 * flap,
    armRight: -148 - 14 * flap,
    legLeft: -10 * up,
    legRight: -10 * up,
    lookX: 0,
    lookY: -4,
    blink: 0,
    happy: 1,
    open: 1,
  };
}

/**
 * Holding a newspaper in both hands (the arms reach in to its top corners),
 * eyes running along the lines and back, a slow nod now and then.
 */
function read(time: number): MascotPose {
  const breath = Math.sin((TAU * time) / 3.2);
  // Eyes sweep a line left to right in 1.6 s, then jump back for the next one.
  const line = (time % 1.6) / 1.6;
  return {
    ...STILL,
    lift: 0,
    lean: 0.8 * Math.sin(time * 0.4),
    scaleX: 1 - 0.012 * breath,
    scaleY: 1 + 0.022 * breath,
    armLeft: -24 + 1.5 * Math.sin(time * 0.9),
    armRight: 24 + 1.5 * Math.sin(time * 0.9 + 0.4),
    legLeft: 0,
    legRight: 0,
    lookX: -8 + 16 * smooth(line * 1.15),
    lookY: 9,
    blink: blinkAt(time),
    happy: 0,
    open: 0,
    nod: 0.12 + 0.06 * Math.sin(time * 0.7),
  };
}

/**
 * The pose for this moment. `plan` says what to dance (style and move) in
 * `dance` mode; `reaction` overlays a gesture started `reactionAge` seconds ago.
 */
export function mascotPose(
  mode: MascotMode,
  time: number,
  beat: BeatState,
  plan: DancePlan | null = null,
  reaction: MascotReaction | null = null,
  reactionAge = 0,
): MascotPose {
  if (reaction === 'cheer') return cheer(time, beat);
  let pose: MascotPose;
  switch (mode) {
    case 'idle':
      pose = idle(time);
      break;
    case 'dance':
      pose = dance(time, beat, plan);
      break;
    case 'listen':
      pose = listen(time, beat);
      break;
    case 'cheer':
      pose = cheer(time, beat);
      break;
    case 'sit':
    case 'sitIdle':
      pose = sit(time, beat, mode === 'sit' && beat.active);
      break;
    case 'read':
      pose = read(time);
      break;
  }
  // No waving from the floor: the power move finishes first.
  const onFloor = mode === 'dance' && plan?.move && isPowerMove(plan.move.kind);
  const seated = mode === 'sit' || mode === 'sitIdle';
  if (reaction === 'wave' && seated) {
    // Its hand props it up: it greets with a grin instead, still looking at the list.
    const fade = Math.min(1, reactionAge / 0.2, (REACTION_SECONDS.wave - reactionAge) / 0.3);
    pose = { ...pose, happy: Math.max(pose.happy, fade), open: Math.max(pose.open, 0.6 * fade) };
  } else if (reaction === 'wave' && !onFloor) {
    const fade = Math.min(1, reactionAge / 0.2, (REACTION_SECONDS.wave - reactionAge) / 0.3);
    pose = {
      ...pose,
      armRight: pose.armRight + (-145 + 28 * Math.sin(reactionAge * 15) - pose.armRight) * fade,
      lookX: 0,
      lookY: 0,
      happy: Math.max(pose.happy, fade),
      open: Math.max(pose.open, 0.6 * fade),
    };
  }
  return pose;
}

/** The calm pose for people who asked for reduced motion: no bouncing, just a blink. */
export function stillPose(time: number): MascotPose {
  return { ...idle(0), blink: blinkAt(time) };
}
