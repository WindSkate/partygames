import { MUSIC_BPM_RANGE } from '@freepotato/protocol';

/** Onset envelope resolution: 200 frames per second (5 ms). */
const FRAMES_PER_SECOND = 200;
/** Tempos considered; others are folded into this range by the autocorrelation lag limits. */
const SEARCH_BPM = { min: 60, max: 200 } as const;
/** Most dance and pop music sits around here; octave errors are pulled toward it. */
const PREFERRED_BPM = 120;
/**
 * A pick is doubled when the correlation at half its lag is nearly as strong:
 * then a hit really lands on every half of it (fast four-on-the-floor music
 * like gabber, which the pull toward 120 would otherwise halve).
 */
const DOUBLE_TEMPO_RATIO = 0.8;

/**
 * Estimates the tempo of mono samples (ideally low-passed, so the kick drum
 * dominates). Builds an onset-strength envelope, autocorrelates it over the
 * lags of 60–200 BPM, weights the result toward ~120 BPM to avoid half/double
 * tempo picks, doubles it when a hit lands on every half beat too (fast
 * music), and refines the peak between frames. Null for silence or noise.
 */
export function estimateBpm(samples: Float32Array, sampleRate: number): number | null {
  const hop = Math.max(1, Math.round(sampleRate / FRAMES_PER_SECOND));
  const frameCount = Math.floor(samples.length / hop);
  if (frameCount < FRAMES_PER_SECOND * 4) return null;

  const energy = new Float32Array(frameCount);
  for (let frame = 0; frame < frameCount; frame++) {
    let sum = 0;
    for (let i = frame * hop; i < (frame + 1) * hop; i++) sum += samples[i]! * samples[i]!;
    energy[frame] = Math.sqrt(sum / hop);
  }

  // Rises in loudness mark beats; mean removal keeps steady parts from correlating.
  const onset = new Float32Array(frameCount);
  for (let frame = 1; frame < frameCount; frame++) {
    onset[frame] = Math.max(0, energy[frame]! - energy[frame - 1]!);
  }
  const mean = onset.reduce((total, value) => total + value, 0) / frameCount;
  for (let frame = 0; frame < frameCount; frame++) onset[frame]! -= mean;

  const minLag = Math.floor((60 * FRAMES_PER_SECOND) / SEARCH_BPM.max);
  const maxLag = Math.ceil((60 * FRAMES_PER_SECOND) / SEARCH_BPM.min);
  const correlation = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let frame = 0; frame + lag < frameCount; frame++)
      sum += onset[frame]! * onset[frame + lag]!;
    correlation[lag] = sum / (frameCount - lag);
  }

  let bestLag = -1;
  let bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const value = correlation[lag]!;
    if (value <= 0 || value < correlation[lag - 1]! || value < correlation[lag + 1]!) continue;
    const bpm = (60 * FRAMES_PER_SECOND) / lag;
    const octaves = Math.log2(bpm / PREFERRED_BPM);
    const score = value * Math.exp(-0.5 * (octaves / 0.6) ** 2);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return null;

  // Half the lag (double the tempo), if it is a peak about as strong: the faster tempo is real.
  const half = Math.round(bestLag / 2);
  let halfPeak = -1;
  for (let lag = Math.max(minLag, half - 2); lag <= Math.min(maxLag, half + 2); lag++) {
    if (halfPeak < 0 || correlation[lag]! > correlation[halfPeak]!) halfPeak = lag;
  }
  if (
    halfPeak > 0 &&
    correlation[halfPeak]! >= correlation[halfPeak - 1]! &&
    correlation[halfPeak]! >= correlation[halfPeak + 1]! &&
    correlation[halfPeak]! >= DOUBLE_TEMPO_RATIO * correlation[bestLag]!
  ) {
    bestLag = halfPeak;
  }

  // Parabolic interpolation around the peak gives a sub-frame lag.
  const left = correlation[bestLag - 1]!;
  const peak = correlation[bestLag]!;
  const right = correlation[bestLag + 1]!;
  const curvature = left - 2 * peak + right;
  const shift = curvature < 0 ? (0.5 * (left - right)) / curvature : 0;
  const bpm = (60 * FRAMES_PER_SECOND) / (bestLag + shift);
  if (bpm < MUSIC_BPM_RANGE.min || bpm > MUSIC_BPM_RANGE.max) return null;
  return Math.round(bpm * 10) / 10;
}

/** How much of a track is analysed: enough beats for a stable answer, quick to decode. */
const ANALYSIS_SECONDS = 45;
const ANALYSIS_SAMPLE_RATE = 22_050;

/** Decodes an audio file in the browser and estimates its tempo; null when it cannot. */
export async function detectBpm(file: Blob): Promise<number | null> {
  try {
    const decoder = new OfflineAudioContext(1, 1, ANALYSIS_SAMPLE_RATE);
    const decoded = await decoder.decodeAudioData(await file.arrayBuffer());
    // Skip intros: start a quarter in when the track is long enough.
    const offset = decoded.duration > ANALYSIS_SECONDS * 1.5 ? decoded.duration / 4 : 0;
    const seconds = Math.min(ANALYSIS_SECONDS, decoded.duration - offset);
    const length = Math.floor(seconds * ANALYSIS_SAMPLE_RATE);
    if (length <= 0) return null;

    const context = new OfflineAudioContext(1, length, ANALYSIS_SAMPLE_RATE);
    const source = context.createBufferSource();
    source.buffer = decoded;
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 180;
    source.connect(lowpass).connect(context.destination);
    source.start(0, offset, seconds);
    const rendered = await context.startRendering();
    return estimateBpm(rendered.getChannelData(0), ANALYSIS_SAMPLE_RATE);
  } catch {
    return null;
  }
}
