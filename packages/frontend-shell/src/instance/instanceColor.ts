// The instance color is the user's own; the text drawn on it is computed here so a filled label stays readable whatever they chose.
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function channels(hex: string): [number, number, number] {
  if (!HEX.test(hex)) {
    throw new Error(`"${hex}" is not a hex color (#rgb or #rrggbb)`);
  }
  const full = hex.length === 4 ? `#${[1, 2, 3].map((i) => (hex[i] as string).repeat(2)).join('')}` : hex;
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

// WCAG relative luminance.
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// Black or white, whichever reads better on `background`; the better of the two is always at least 4.5:1.
export function readableTextOn(background: string): '#000000' | '#ffffff' {
  return contrastRatio('#000000', background) >= contrastRatio('#ffffff', background) ? '#000000' : '#ffffff';
}
