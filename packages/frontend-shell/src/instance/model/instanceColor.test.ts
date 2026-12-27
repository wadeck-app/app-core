import { describe, expect, it } from 'vitest';
import { contrastRatio, readableTextOn } from './instanceColor.js';

const COLORS = ['#d97706', '#ffffff', '#000000', '#fa0', '#16a34a', '#2563eb', '#dc2626', '#7c3aed', '#facc15', '#808080', '#777777', '#0ea5e9', '#be185d', '#fde68a'];

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for the same color', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#123456', '#123456')).toBeCloseTo(1, 5);
  });
});

describe('readableTextOn', () => {
  for (const color of COLORS) {
    it(`reaches 4.5:1 on ${color}`, () => {
      expect(contrastRatio(readableTextOn(color), color)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('picks dark text on light colors and light text on dark ones', () => {
    expect(readableTextOn('#facc15')).toBe('#000000');
    expect(readableTextOn('#1e3a8a')).toBe('#ffffff');
  });

  it('refuses a color that is not a hex, naming it', () => {
    expect(() => readableTextOn('red')).toThrow('"red"');
  });
});
