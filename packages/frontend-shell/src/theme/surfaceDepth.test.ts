import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SURFACE_DEPTH, MAX_SURFACE_DEPTH, SURFACE_DEPTH_KEY, readSurfaceDepth, writeSurfaceDepth } from './surfaceDepth.js';

describe('surface depth (the user setting of the Theme popup)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('is 8 percent until the user changes it', () => {
    expect(DEFAULT_SURFACE_DEPTH).toBe(8);
    expect(readSurfaceDepth()).toBe(8);
  });

  it('keeps a stored whole number from 0 to 24', () => {
    writeSurfaceDepth(0);
    expect(readSurfaceDepth()).toBe(0);
    writeSurfaceDepth(6);
    expect(localStorage.getItem(SURFACE_DEPTH_KEY)).toBe('6');
    expect(readSurfaceDepth()).toBe(6);
    writeSurfaceDepth(24);
    expect(readSurfaceDepth()).toBe(24);
  });

  it('refuses a value outside 0..24 or not a whole number, naming the range', () => {
    expect(() => writeSurfaceDepth(MAX_SURFACE_DEPTH + 1)).toThrow(/0 to 24/);
    expect(() => writeSurfaceDepth(-1)).toThrow(/0 to 24/);
    expect(() => writeSurfaceDepth(4.5)).toThrow(/whole number/);
  });

  it('says once that a stored value is unusable and uses the default, never silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem(SURFACE_DEPTH_KEY, 'deep');
    expect(readSurfaceDepth()).toBe(8);
    expect(readSurfaceDepth()).toBe(8);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(SURFACE_DEPTH_KEY);
    localStorage.setItem(SURFACE_DEPTH_KEY, '42');
    expect(readSurfaceDepth()).toBe(8);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
