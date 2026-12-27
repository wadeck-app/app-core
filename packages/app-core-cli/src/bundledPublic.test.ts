import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledPublicDir, findInPublic, publicDirCandidates } from './bundledPublic.js';

describe('bundledPublic', () => {
  let pkg: string;
  beforeEach(() => {
    pkg = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-public-'));
    fs.writeFileSync(path.join(pkg, 'package.json'), '{}');
  });
  afterEach(() => fs.rmSync(pkg, { recursive: true, force: true }));

  const makePublic = (...segments: string[]) => {
    const dir = path.join(pkg, ...segments);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>');
    return dir;
  };

  it('finds public next to the bundle (dist/)', () => {
    const dir = makePublic('dist', 'public');
    expect(bundledPublicDir(path.join(pkg, 'dist'))).toBe(dir);
  });

  it('finds dist/public from a file in a sub-folder of dist/, however deep', () => {
    const dir = makePublic('dist', 'public');
    expect(bundledPublicDir(path.join(pkg, 'dist', 'serve'))).toBe(dir);
    expect(bundledPublicDir(path.join(pkg, 'dist', 'check', 'views'))).toBe(dir);
  });

  it('finds the dist/public of the package from the sources, however deep', () => {
    const dir = makePublic('dist', 'public');
    expect(bundledPublicDir(path.join(pkg, 'src'))).toBe(dir);
    expect(bundledPublicDir(path.join(pkg, 'src', 'check', 'views'))).toBe(dir);
  });

  it('stops at the package: a public folder above it is not looked at', () => {
    const outer = path.dirname(pkg);
    expect(publicDirCandidates(path.join(pkg, 'src')).some((candidate) => candidate.startsWith(outer + path.sep) && !candidate.startsWith(pkg))).toBe(false);
  });

  it('names what it looked for when nothing is there', () => {
    const { file, candidates } = findInPublic(path.join(pkg, 'src', 'serve'), 'build-info.json');
    expect(file).toBeUndefined();
    expect(candidates).toContain(path.join(pkg, 'dist', 'public', 'build-info.json'));
    expect(bundledPublicDir(path.join(pkg, 'src'))).toBe(path.join(pkg, 'src', 'public'));
  });
});
