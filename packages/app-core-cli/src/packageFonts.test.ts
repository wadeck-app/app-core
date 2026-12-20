import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { packageModule } from './package.js';
import { BASE_MANIFEST, makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];

function module_(fonts: unknown, files: Record<string, string | null> = {}): string {
  const base = BASE_MANIFEST;
  const dir = makeModule({ 'manifest.json': JSON.stringify({ ...base, fonts }, null, 2), ...files });
  dirs.push(dir);
  return dir;
}

function outDir(): string {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-out-'));
  dirs.push(base);
  return path.join(base, 'dist-module');
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

describe('packageModule: fonts', () => {
  it('copies the font files into dsl-lib/fonts/ and declares them with dsl-lib paths', async () => {
    const out = outDir();
    const dir = module_([{ family: 'Inter', weight: '100 900', file: 'src/commons/fonts/Inter.woff2' }], { 'src/commons/fonts/Inter.woff2': 'woff2-bytes' });
    await packageModule({ moduleDir: dir, outDir: out, version: '1.0.0' });

    expect(fs.readFileSync(path.join(out, 'dsl-lib', 'fonts', 'Inter.woff2'), 'utf8')).toBe('woff2-bytes');
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest['fonts']).toEqual([{ family: 'Inter', weight: '100 900', style: 'normal', file: './dsl-lib/fonts/Inter.woff2' }]);
  });

  it('names the file and the entry when a font file is missing', async () => {
    const dir = module_([{ family: 'Inter', weight: 400, file: 'src/commons/fonts/missing.woff2' }]);
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/fonts\[0\].*src\/commons\/fonts\/missing\.woff2/s);
  });

  it('refuses two fonts with the same file name from different folders', async () => {
    const dir = module_(
      [
        { family: 'A', weight: 400, file: 'src/commons/a/x.woff2' },
        { family: 'A', weight: 700, file: 'src/commons/b/x.woff2' },
      ],
      { 'src/commons/a/x.woff2': '1', 'src/commons/b/x.woff2': '2' },
    );
    await expect(packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' })).rejects.toThrow(/x\.woff2.*same name/s);
  });

  it('warns, without failing, above 400 KB', async () => {
    const dir = module_([{ family: 'Big', weight: 400, file: 'src/commons/big.woff2' }], { 'src/commons/big.woff2': 'x'.repeat(401 * 1024) });
    const result = await packageModule({ moduleDir: dir, outDir: outDir(), version: '1.0.0' });
    expect(result.warnings.join('\n')).toMatch(/big\.woff2.*KB/);
  });
});
