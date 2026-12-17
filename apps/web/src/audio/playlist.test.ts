import { describe, expect, it } from 'vitest';
import type { MusicTrack } from '@freepotato/protocol';
import { Playlist } from './playlist.ts';

const track = (id: string): MusicTrack => ({
  id,
  title: `Track ${id}`,
  key: `uploads/${id.repeat(64).slice(0, 64)}.mp3`,
  bpm: null,
});
const tracks = ['a', 'b', 'c', 'd'].map(track);

/** Deterministic pseudo-random numbers in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

describe('Playlist', () => {
  it('returns nothing without tracks and repeats a single track', () => {
    const playlist = new Playlist('random');
    expect(playlist.next()).toBeNull();
    playlist.setTracks([track('a')]);
    expect([playlist.next(), playlist.next()].map((entry) => entry?.id)).toEqual(['a', 'a']);
  });

  it('never plays the same lobby track twice in a row', () => {
    const playlist = new Playlist('random', seeded(7));
    playlist.setTracks(tracks);
    let previous = playlist.next();
    for (let i = 0; i < 200; i++) {
      const current = playlist.next();
      expect(current?.id).not.toBe(previous?.id);
      previous = current;
    }
  });

  it('plays every game track once per round, without a repeat across rounds', () => {
    const playlist = new Playlist('shuffle', seeded(3));
    playlist.setTracks(tracks);
    const played = Array.from({ length: 40 }, () => playlist.next()?.id);
    for (let round = 0; round < 10; round++) {
      expect(new Set(played.slice(round * 4, round * 4 + 4)).size).toBe(4);
    }
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });

  it('drops removed tracks from the queue', () => {
    const playlist = new Playlist('shuffle', seeded(5));
    playlist.setTracks(tracks);
    playlist.next();
    playlist.setTracks([track('a'), track('b')]);
    const next = Array.from({ length: 6 }, () => playlist.next()?.id);
    expect(next.every((id) => id === 'a' || id === 'b')).toBe(true);
    expect(playlist.has(track('c'))).toBe(false);
  });
});
