import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveFonts } from '../src/dsl/dslLib.js';
import { parseManifest } from '../src/manifest/manifest.js';

const widget = { kind: 'widget', slot: 'dashboard', view: { type: 'inline', value: { $type: 'Badge', label: 'x' } } };
const manifestWith = (file: string) =>
  parseManifest({ id: 'm1', version: '1.2.3', backendEntryPath: './b.cjs', extensionPoints: [widget], fonts: [{ family: 'Inter', weight: '100 900', file }] });

describe('resolveFonts', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fonts-'));
    fs.mkdirSync(path.join(dir, 'dsl-lib', 'fonts'), { recursive: true });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('returns undefined without fonts', () => {
    const m = parseManifest({ id: 'm1', version: '1.0.0', backendEntryPath: './b.cjs', extensionPoints: [widget] });
    expect(resolveFonts('m1', m, dir)).toBeUndefined();
  });

  it('returns cache-busted urls under the dsl-lib route', () => {
    fs.writeFileSync(path.join(dir, 'dsl-lib', 'fonts', 'inter.woff2'), 'abc');
    const fonts = resolveFonts('m1', manifestWith('./dsl-lib/fonts/inter.woff2'), dir);
    expect(fonts).toHaveLength(1);
    expect(fonts?.[0]).toMatchObject({ family: 'Inter', weight: '100 900', style: 'normal' });
    expect(fonts?.[0]?.url).toMatch(/^\/api\/modules\/m1\/_lib\/fonts\/inter\.woff2\?v=1\.2\.3-/);
  });

  it('names the missing file', () => {
    expect(() => resolveFonts('m1', manifestWith('./dsl-lib/fonts/nope.woff2'), dir)).toThrow(/fonts.*nope\.woff2.*does not exist/s);
  });
});
