import { useCallback, useEffect, useState } from 'react';

/** Virtual canvas size the whole TV screen UI is designed for. */
export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

/** Bounds for the user-adjustable multiplier on top of the automatic fit. */
export const USER_SCALE_MIN = 0.5;
export const USER_SCALE_MAX = 1;
export const USER_SCALE_STEP = 0.05;

const STORAGE_KEY = 'freepotato.tvScale';

function clampUserScale(value: number): number {
  const clamped = Math.min(USER_SCALE_MAX, Math.max(USER_SCALE_MIN, value));
  // Round to the step grid to avoid float drift like 0.8500000001.
  return Math.round(clamped / USER_SCALE_STEP) * USER_SCALE_STEP;
}

function readStoredUserScale(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? clampUserScale(value) : null;
  } catch {
    return null;
  }
}

function storeUserScale(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // Storage may be unavailable (private mode on some TV browsers); scale still works for the session.
  }
}

/** `?scale=0.8` in the URL wins and is persisted, then localStorage, then 1. */
function readInitialUserScale(): number {
  const param = new URLSearchParams(window.location.search).get('scale');
  if (param !== null) {
    const value = Number(param);
    if (Number.isFinite(value) && value > 0) {
      const clamped = clampUserScale(value);
      storeUserScale(clamped);
      return clamped;
    }
  }
  return readStoredUserScale() ?? 1;
}

function readViewport(): { width: number; height: number } {
  // visualViewport reflects pinch zoom and on-screen UI more accurately where available.
  const vv = window.visualViewport;
  return {
    width: vv?.width ?? window.innerWidth,
    height: vv?.height ?? window.innerHeight,
  };
}

export interface StageScale {
  /** Final CSS transform scale applied to the 1920×1080 canvas. */
  scale: number;
  /** Offset of the canvas inside the viewport, in CSS pixels (letterboxing). */
  offsetX: number;
  offsetY: number;
  /** User multiplier in [USER_SCALE_MIN, USER_SCALE_MAX]. */
  userScale: number;
  increase: () => void;
  decrease: () => void;
  reset: () => void;
}

/**
 * Fits the fixed virtual canvas into the current viewport regardless of the browser's
 * zoom level (TV browsers often force a huge zoom), then applies a user multiplier
 * that also compensates for TV overscan.
 */
export function useStageScale(): StageScale {
  const [viewport, setViewport] = useState(readViewport);
  const [userScale, setUserScale] = useState(readInitialUserScale);

  useEffect(() => {
    const update = () => setViewport(readViewport());
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  const change = useCallback((next: (current: number) => number) => {
    setUserScale((current) => {
      const value = clampUserScale(next(current));
      storeUserScale(value);
      return value;
    });
  }, []);

  const increase = useCallback(() => change((s) => s + USER_SCALE_STEP), [change]);
  const decrease = useCallback(() => change((s) => s - USER_SCALE_STEP), [change]);
  const reset = useCallback(() => change(() => 1), [change]);

  const fit = Math.min(viewport.width / STAGE_WIDTH, viewport.height / STAGE_HEIGHT);
  const scale = fit * userScale;

  return {
    scale,
    offsetX: (viewport.width - STAGE_WIDTH * scale) / 2,
    offsetY: (viewport.height - STAGE_HEIGHT * scale) / 2,
    userScale,
    increase,
    decrease,
    reset,
  };
}
