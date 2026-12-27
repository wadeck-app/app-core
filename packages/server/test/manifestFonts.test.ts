import { describe, it, expect } from 'vitest';
import { parseManifest, parseSourceManifest } from '../src/manifest/manifest.js';
import { libContentType } from '../src/dsl/dslLib.js';

const widget = { kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge', label: 'x' } } };
const built = (fonts: unknown) => ({ id: 'm1', version: '1.0.0', backendEntryPath: './b.cjs', extensionPoints: [widget], fonts });
const source = (fonts: unknown) => ({ id: 'm1', extensionPoints: [widget], fonts });

describe('manifest fonts', () => {
  it('accepts a built font and defaults the style to normal', () => {
    const m = parseManifest(built([{ family: 'Inter', weight: '100 900', file: './dsl-lib/fonts/inter.woff2' }]));
    expect(m.fonts).toEqual([{ family: 'Inter', weight: '100 900', style: 'normal', file: './dsl-lib/fonts/inter.woff2' }]);
  });

  it('accepts a numeric weight and an italic style', () => {
    const m = parseManifest(built([{ family: 'Inter', weight: 400, style: 'italic', file: './dsl-lib/fonts/i.woff2' }]));
    expect(m.fonts?.[0]?.weight).toBe(400);
  });

  it('accepts a source font relative to the module root', () => {
    expect(parseSourceManifest(source([{ family: 'Inter', weight: 400, file: 'assets/inter.woff2' }])).fonts).toHaveLength(1);
  });

  it.each([
    ['blank family', { family: ' ', weight: 400, file: 'a.woff2' }, /family/],
    ['not woff2', { family: 'A', weight: 400, file: 'a.ttf' }, /woff2/],
    ['bad style', { family: 'A', weight: 400, style: 'oblique', file: 'a.woff2' }, /style/],
    ['escaping path', { family: 'A', weight: 400, file: '../a.woff2' }, /inside/],
    ['absolute path', { family: 'A', weight: 400, file: '/a.woff2' }, /inside/],
    ['bad weight', { family: 'A', weight: 'bold', file: 'a.woff2' }, /weight/],
  ])('rejects a source font: %s', (_n, font, re) => {
    expect(() => parseSourceManifest(source([font]))).toThrow(re);
  });

  it('rejects a built font outside dsl-lib/', () => {
    expect(() => parseManifest(built([{ family: 'A', weight: 400, file: './fonts/a.woff2' }]))).toThrow(/dsl-lib/);
  });

  it('rejects a duplicate family/weight/style, naming it', () => {
    const f = { family: 'A', weight: 400, file: 'a.woff2' };
    expect(() => parseSourceManifest(source([f, { ...f, file: 'b.woff2' }]))).toThrow(/duplicate.*A.*400/i);
  });

  it('serves woff2 as font/woff2', () => {
    expect(libContentType('x/a.woff2')).toBe('font/woff2');
  });
});
