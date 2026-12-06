import { useSyncExternalStore } from 'react';
import { DEFAULT_SURFACE_STEP, MAX_SURFACE_STEP } from '@wadeck-app/dsl-ui';

// The depth step of the surface levels (percent), the user setting of the Theme popup. dsl-ui owns the tokens and the limits; the shell
// owns the choice and keeps it with the other theme preferences, in this browser.
export const SURFACE_DEPTH_KEY = 'app-core.theme.surface-depth';
export const DEFAULT_SURFACE_DEPTH = DEFAULT_SURFACE_STEP;
// The user asked to go up to 24 in steps of 2. dsl-ui itself caps its step at MAX_SURFACE_STEP (10): past it the text on level 4 is under 4.5:1
// (its contrast test). The popover says so above that value, and SurfaceDepthApplier sets the variable itself (dsl-ui's hook would cap it).
export const MAX_SURFACE_DEPTH = 24;
export const SURFACE_DEPTH_INCREMENT = 2;
export const CONTRAST_SAFE_DEPTH = MAX_SURFACE_STEP;

const listeners = new Set<() => void>();
const warned = new Set<string>();

// The stored depth. A value that is not a whole number from 0 to 10 is said once and the default applies: never used silently.
export function readSurfaceDepth(): number {
  const stored = localStorage.getItem(SURFACE_DEPTH_KEY);
  if (stored === null) {
    return DEFAULT_SURFACE_DEPTH;
  }
  const value = Number(stored);
  if (stored.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= MAX_SURFACE_DEPTH) {
    return value;
  }
  if (!warned.has(stored)) {
    warned.add(stored);
    console.warn(`[theme] Ignoring surface depth "${stored}" in localStorage "${SURFACE_DEPTH_KEY}": expected a whole number from 0 to ${MAX_SURFACE_DEPTH}. The default (${DEFAULT_SURFACE_DEPTH}) is used.`);
  }
  return DEFAULT_SURFACE_DEPTH;
}

export function writeSurfaceDepth(percent: number): void {
  if (!Number.isInteger(percent)) {
    throw new Error(`The surface depth is a whole number, got ${percent}.`);
  }
  if (percent < 0 || percent > MAX_SURFACE_DEPTH) {
    throw new Error(`The surface depth is from 0 to ${MAX_SURFACE_DEPTH} percent, got ${percent}.`);
  }
  localStorage.setItem(SURFACE_DEPTH_KEY, String(percent));
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // A change made in another tab.
  const onStorage = (e: StorageEvent): void => {
    if (e.key === SURFACE_DEPTH_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSurfaceDepth(): [number, (percent: number) => void] {
  const depth = useSyncExternalStore(subscribe, readSurfaceDepth);
  return [depth, writeSurfaceDepth];
}
