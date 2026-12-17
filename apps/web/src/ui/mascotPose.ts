import type { BeatState } from '../audio/beat.ts';

/**
 * What the mascot is doing. `dance` follows the music, `listen` is for a
 * question's own sound (the music is faded out), `cheer` jumps with both arms up.
 */
export type MascotMode = 'idle' | 'dance' | 'listen' | 'cheer';

/** A short gesture on top of the current mode. */
export type MascotReaction = 'wave' | 'cheer';

export const REACTION_SECONDS: Record<MascotReaction, number> = { wave: 2, cheer: 2.4 };

/** Target values for the SVG parts; the component eases toward them every frame. */
export interface MascotPose {
  /** Whole figure: lift in px (negative is up) and lean in degrees around the feet. */
  lift: number;
  lean: number;
  /** Body squash and stretch around its bottom. */
  scaleX: number;
  scaleY: number;
  /** Arm angles in degrees; 0 hangs straight down, positive swings the left arm out. */
  armLeft: number;
  armRight: number;
  /** Foot lifts in px (negative is up). */
  legLeft: number;
  legRight: number;
  /** Pupil offset in px. */
  lookX: number;
  lookY: number;
  /** 0 open … 1 closed. */
  blink: number;
  /** Closed happy eyes (^^) and an open mouth. */
  happy: number;
  open: number;
}

const TAU = Math.PI * 2;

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

function dance(time: number, beat: BeatState): MascotPose {
  const k = 0.45 + 0.55 * beat.intensity;
  const phase = beat.phase;
  // A two-beat cycle drives the sway, the arms and the steps.
  const swing = Math.sin((TAU * beat.beat) / 2);
  const hit = Math.exp(-phase * 7);
  const up = Math.sin(Math.PI * phase);
  // Every other two bars: hands up and a big grin.
  const party = Math.floor(beat.beat / 8) % 2 === 1;
  const wiggle = 10 * Math.sin(TAU * phase * 2);
  return {
    lift: -24 * k * up,
    lean: 7 * k * swing,
    scaleX: 1 + 0.08 * k * hit - 0.02 * k * up,
    scaleY: 1 - 0.09 * k * hit + 0.04 * k * up,
    armLeft: party ? 140 + 22 * swing + wiggle : 30 + k * 100 * (0.5 + 0.5 * swing) + wiggle * 0.5,
    armRight: party
      ? -140 + 22 * swing - wiggle
      : -30 - k * 100 * (0.5 - 0.5 * swing) - wiggle * 0.5,
    legLeft: -16 * k * Math.max(0, swing),
    legRight: -16 * k * Math.max(0, -swing),
    lookX: 5 * swing,
    lookY: -3,
    blink: party ? 0 : blinkAt(time),
    happy: party ? 1 : 0,
    open: party ? 1 : 0.35 * hit,
  };
}

function listen(time: number, beat: BeatState): MascotPose {
  const nod = beat.active ? Math.sin(TAU * beat.phase) * (0.4 + 0.6 * beat.intensity) : 0;
  return {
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

function cheer(time: number, beat: BeatState): MascotPose {
  const phase = beat.active ? beat.phase : (time * 1.7) % 1;
  const up = Math.sin(Math.PI * phase);
  const flap = Math.sin(time * 13);
  return {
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

/** The pose for this moment; `reaction` overlays a gesture started `reactionAge` seconds ago. */
export function mascotPose(
  mode: MascotMode,
  time: number,
  beat: BeatState,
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
      pose = dance(time, beat);
      break;
    case 'listen':
      pose = listen(time, beat);
      break;
    case 'cheer':
      pose = cheer(time, beat);
      break;
  }
  if (reaction === 'wave') {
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
