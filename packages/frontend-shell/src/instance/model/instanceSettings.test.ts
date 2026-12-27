import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, SETTINGS_KEY, patchOverrides, readOverrides, resetOverrides, resolve, validateField } from './instanceSettings.js';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('validateField', () => {
  it('accepts the limits and refuses one more, naming the field and the count', () => {
    expect(validateField('label', 'x'.repeat(LIMITS.label))).toBeUndefined();
    expect(validateField('label', 'x'.repeat(LIMITS.label + 1))).toMatch(/Label.*at most 24.*25/);
    expect(validateField('titlePrefix', 'y'.repeat(LIMITS.titlePrefix))).toBeUndefined();
    expect(validateField('titlePrefix', 'y'.repeat(LIMITS.titlePrefix + 1))).toMatch(/Title prefix.*at most 16.*17/);
  });

  it('refuses an empty label but allows an empty prefix (no prefix)', () => {
    expect(validateField('label', '  ')).toMatch(/Label.*required/);
    expect(validateField('titlePrefix', '')).toBeUndefined();
  });

  it('accepts #rgb, #rrggbb, primary and none; refuses anything else', () => {
    for (const ok of ['#fa0', '#d97706', 'primary', 'none']) {
      expect(validateField('color', ok)).toBeUndefined();
    }
    expect(validateField('color', 'red')).toMatch(/Colour.*#rgb or #rrggbb.*"red"/);
    expect(validateField('color', '#ffff')).toMatch(/Colour/);
  });
});

describe('resolve', () => {
  const defaults = { label: 'DEV', color: '#d97706', titlePrefix: 'dev' };

  it('is the file defaults, today\'s size and weight, with no override', () => {
    expect(resolve(defaults, {})).toEqual({ label: 'DEV', color: '#d97706', titlePrefix: 'dev', size: 'M', bold: true });
  });

  it('lets each override win, an empty prefix and "none" meaning nothing', () => {
    expect(resolve(defaults, { label: 'X', color: 'primary', titlePrefix: '', size: 'XL', bold: false })).toEqual({ label: 'X', color: 'primary', titlePrefix: undefined, size: 'XL', bold: false });
    expect(resolve(defaults, { color: 'none' }).color).toBeUndefined();
  });
});

describe('overrides in the browser', () => {
  it('starts empty, keeps a patch, and reset drops it', () => {
    expect(readOverrides()).toEqual({});
    patchOverrides({ label: 'Mine', size: 'L' });
    patchOverrides({ bold: false });
    expect(readOverrides()).toEqual({ label: 'Mine', size: 'L', bold: false });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) as string)).toEqual({ label: 'Mine', size: 'L', bold: false });
    resetOverrides();
    expect(readOverrides()).toEqual({});
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  });

  it('says what is wrong in a stored value, and ignores only that value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ label: 'ok', color: 'red', size: 'XXL', other: 1 }));
    expect(readOverrides()).toEqual({ label: 'ok' });
    const said = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(said).toContain(SETTINGS_KEY);
    expect(said).toContain('color');
    expect(said).toContain('size');
    expect(said).toContain('other');
  });

  it('says so when the stored text is not JSON', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(SETTINGS_KEY, '{nope');
    expect(readOverrides()).toEqual({});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not valid JSON'));
  });

  it('refuses to store an invalid value', () => {
    expect(() => patchOverrides({ color: 'red' })).toThrow('Colour');
  });
});
