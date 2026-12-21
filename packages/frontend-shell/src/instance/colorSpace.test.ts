import { describe, expect, it } from 'vitest';
import { hexToHsv, hexToRgb, hsvToHex, rgbToHex } from './colorSpace.js';

describe('colorSpace', () => {
  it('reads #rgb and #rrggbb', () => {
    expect(hexToRgb('#fa0')).toEqual([255, 170, 0]);
    expect(hexToRgb('#D97706')).toEqual([217, 119, 6]);
  });

  it('refuses a color that is not a hex, naming it', () => {
    expect(() => hexToRgb('red')).toThrow('"red"');
  });

  it('writes lowercase #rrggbb and clamps', () => {
    expect(rgbToHex([217, 119, 6])).toBe('#d97706');
    expect(rgbToHex([300, -4, 0.4])).toBe('#ff0000');
  });

  it('knows the primaries in hsv', () => {
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv('#00ff00').h).toBe(120);
    expect(hexToHsv('#0000ff').h).toBe(240);
    expect(hexToHsv('#ffffff')).toEqual({ h: 0, s: 0, v: 1 });
    expect(hexToHsv('#000000').v).toBe(0);
  });

  it('round-trips colors through hsv', () => {
    for (const hex of ['#d97706', '#16a34a', '#2563eb', '#7c3aed', '#be185d', '#808080', '#123456', '#fedcba']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });
});
