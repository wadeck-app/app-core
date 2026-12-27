import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

// Muted text on the muted background (the neutral pill, the muted cards) must reach WCAG AA 4.5:1 in every palette: a palette that darkens muted-bg
// without moving the muted text under it fails here, with the palette named.
const SRC = path.resolve(import.meta.dirname, '..');
const PALETTES = fs.readFileSync(path.join(SRC, 'theme', 'palettes.css'), 'utf8');
const THEME = fs.readFileSync(path.resolve(SRC, '../../../node_modules/@wadeck-app/dsl-ui/src/theme.css'), 'utf8');

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

// The `--color-muted` of dsl-ui's own theme: the first declaration is the light theme, the one after `.dark,` is the dark theme.
function themeMuted(mode: 'light' | 'dark'): string {
  const from = mode === 'light' ? 0 : THEME.indexOf('.dark,');
  const found = /--color-muted:\s*(#[0-9a-fA-F]{6})/.exec(THEME.slice(from));
  if (found === null) {
    throw new Error(`dsl-ui theme.css has no hex --color-muted for the ${mode} theme: the contrast test cannot tell which text color the palettes inherit.`);
  }
  return found[1] as string;
}

const palettes = [...PALETTES.matchAll(/html(:not\(\.dark\)|\.dark)\[data-palette(?:-light)?='([a-z]+)'\]\s*\{([^}]*)\}/g)].map((m) => ({
  name: m[2] as string,
  mode: m[1] === '.dark' ? ('dark' as const) : ('light' as const),
  body: m[3] as string,
}));

describe('palettes: muted text on the muted background', () => {
  it('finds the palettes (the regex follows palettes.css)', () => {
    expect(palettes.length).toBeGreaterThanOrEqual(10);
  });
  for (const palette of palettes) {
    const mutedBg = /--color-muted-bg:\s*(#[0-9a-fA-F]{6})/.exec(palette.body)?.[1];
    if (mutedBg === undefined) {
      continue;
    }
    it(`${palette.mode}/${palette.name} reaches 4.5:1`, () => {
      const muted = /--color-muted:\s*(#[0-9a-fA-F]{6})/.exec(palette.body)?.[1] ?? themeMuted(palette.mode);
      expect(ratio(muted, mutedBg), `muted ${muted} on muted-bg ${mutedBg}`).toBeGreaterThanOrEqual(4.5);
    });
  }
});
