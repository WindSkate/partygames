import { describe, expect, it } from 'vitest';
import type { BeatState } from '../audio/beat.ts';
import { MOVE_BEATS, type DanceMoveKind, type DancePlan } from './choreography.ts';
import { mascotPose, mixPose, wrapAngle, type MascotPose } from './mascotPose.ts';

const beatAt = (beat: number): BeatState => ({
  beat,
  phase: beat - Math.floor(beat),
  intensity: 1,
  active: true,
  bpm: 120,
  track: null,
});

const planWith = (kind: DanceMoveKind, start = 0): DancePlan => ({
  style: kind === 'pump' ? 'gabber' : 'groove',
  move: { kind, start, beats: MOVE_BEATS[kind] },
});

/** The same angle, whatever the number of whole turns. */
const sameAngle = (a: number, b: number, period: number) =>
  Math.abs(wrapAngle(a - b, period)) < 1e-6;

describe('mascotPose', () => {
  it('stands in the plain dance at both ends of every move', () => {
    for (const kind of ['handsUp', 'spin', 'headspin', 'backspin'] as const) {
      const plan = planWith(kind, 8);
      for (const beat of [8, 8 + MOVE_BEATS[kind] - 1e-6]) {
        const plain = mascotPose('dance', 1, beatAt(beat), null);
        const moving = mascotPose('dance', 1, beatAt(beat), plan);
        for (const key of Object.keys(plain) as (keyof MascotPose)[]) {
          if (key === 'roll') expect(sameAngle(moving.roll, plain.roll, 360)).toBe(true);
          else if (key === 'turn') expect(sameAngle(moving.turn, plain.turn, 1)).toBe(true);
          else expect(moving[key]).toBeCloseTo(plain[key], 3);
        }
      }
    }
  });

  it('stands on its head in the middle of a headspin and turns around', () => {
    const plan = planWith('headspin');
    const poses = Array.from({ length: 40 }, (_, i) =>
      mascotPose('dance', 1, beatAt(3 + (8 * i) / 40), plan),
    );
    for (const pose of poses) expect(Math.abs(wrapAngle(pose.roll - 180, 360))).toBeLessThan(10);
    // Seen from the back at some point: the turn passes half a turn.
    expect(poses.some((pose) => Math.abs(wrapAngle(pose.turn - 0.5, 1)) < 0.1)).toBe(true);
  });

  it('spins all the way round on its back', () => {
    const plan = planWith('backspin');
    const rolls = Array.from(
      { length: 200 },
      (_, i) => mascotPose('dance', 1, beatAt(2 + (10 * i) / 200), plan).roll,
    );
    // Angles come wrapped; add up the small steps between samples.
    let turned = 0;
    for (let i = 1; i < rolls.length; i++) turned += wrapAngle(rolls[i]! - rolls[i - 1]!, 360);
    expect(turned).toBeLessThan(-3 * 360);
  });

  it('frowns and stomps in gabber style', () => {
    const plan: DancePlan = { style: 'gabber', move: null };
    const pose = mascotPose('dance', 1, beatAt(10.1), plan);
    expect(pose.fierce).toBe(1);
    expect(mascotPose('dance', 1, beatAt(10.1), null).fierce).toBe(0);
  });

  it('does not wave from the floor', () => {
    const plan = planWith('headspin');
    const plain = mascotPose('dance', 1, beatAt(6), plan);
    const waving = mascotPose('dance', 1, beatAt(6), plan, 'wave', 0.6);
    expect(waving.armRight).toBe(plain.armRight);
  });
});

describe('mixPose', () => {
  it('takes the short way round for angles', () => {
    const from = mascotPose('idle', 0, beatAt(0));
    const mixed = mixPose({ ...from, roll: 350, turn: 0.9 }, { ...from, roll: 10, turn: 0.1 }, 0.5);
    expect(mixed.roll).toBeCloseTo(360);
    expect(mixed.turn).toBeCloseTo(1);
  });

  it('sits and nods down on the beat, still without music', () => {
    const onBeat = mascotPose('sit', 1, beatAt(4));
    const between = mascotPose('sit', 1, beatAt(4.5));
    expect(onBeat.lift).toBeGreaterThan(30);
    expect(onBeat.nod).toBeGreaterThan(0.9);
    expect(between.nod).toBeLessThan(0.1);
    expect(mascotPose('sitIdle', 1, beatAt(4)).nod).toBe(0);
    expect(mascotPose('sit', 1, { ...beatAt(4), active: false }).nod).toBe(0);
  });

  it('keeps the propping arm still while sitting, nodding and greeting', () => {
    const arms = (pose: MascotPose) => [pose.armLeft, pose.armRight, pose.reach, pose.lean];
    const rest = arms(mascotPose('sit', 1, beatAt(4.5)));
    expect(arms(mascotPose('sit', 1, beatAt(4)))).toEqual(rest);
    const greeting = mascotPose('sit', 1, beatAt(4.5), null, 'wave', 1);
    expect(arms(greeting)).toEqual(rest);
    expect(greeting.happy).toBe(1);
    expect(greeting.lookY).toBeLessThan(-5);
  });
});
