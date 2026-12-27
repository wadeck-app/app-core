import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkDslUiVersion, compareDslVersions, installedDslUiVersion, parseDslVersion } from './dslVersion.js';

describe('dsl-ui versions', () => {
  it('parses date, number and commit, and refuses anything else', () => {
    expect(parseDslVersion('2026.11.29-436-a4a82ca6')).toEqual([2026, 11, 29, 436]);
    expect(parseDslVersion('2026.11.29-436')).toEqual([2026, 11, 29, 436]);
    expect(parseDslVersion('1.2.3')).toBeUndefined();
    expect(parseDslVersion('latest')).toBeUndefined();
  });

  it('orders by date, then by number, never by commit', () => {
    expect(compareDslVersions('2026.11.29-436-aaaaaaaa', '2026.11.29-429-ffffffff')).toBeGreaterThan(0);
    expect(compareDslVersions('2026.11.28-999-a', '2026.11.29-1-a')).toBeLessThan(0);
    expect(compareDslVersions('2026.11.29-436-a', '2026.11.29-436-b')).toBe(0);
    expect(compareDslVersions('x', '2026.11.29-436-a')).toBeUndefined();
  });
});

describe('checkDslUiVersion: a module whose dsl-ui is newer than the shell fails at build, not on the page', () => {
  let root: string;
  const install = (dir: string, version: string): void => {
    const pkg = path.join(dir, 'node_modules', '@wadeck-app', 'dsl-ui');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@wadeck-app/dsl-ui', version }));
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsl-version-'));
    fs.mkdirSync(path.join(root, 'mod'), { recursive: true });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('refuses a newer dsl-ui, naming both versions and the way out', () => {
    install(path.join(root, 'mod'), '2026.11.29-434-7852a431');
    const [issue] = checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8').issues;
    expect(issue?.problem).toContain('2026.11.29-434-7852a431');
    expect(issue?.problem).toContain('2026.11.29-429-4bd534a8');
    expect(issue?.fix).toContain('app-core-cli update');
    expect(issue?.fix).toContain('@wadeck-app/dsl-ui@2026.11.29-429-4bd534a8');
  });

  it('names the build-info file of the copy that judged, and what to do when it is a project copy', () => {
    install(path.join(root, 'mod'), '2026.12.24-723-960b070c');
    const file = path.join(root, 'proj', 'node_modules', '@wadeck-app', 'app-core-cli', 'dist', 'public', 'build-info.json');
    const [issue] = checkDslUiVersion(path.join(root, 'mod'), '2026.12.23-714-ea62d9c9', file).issues;
    expect(issue?.problem).toContain(file);
    expect(issue?.fix).toContain('npm install @wadeck-app/app-core-cli@latest');
  });

  it('accepts the same or an older dsl-ui', () => {
    install(path.join(root, 'mod'), '2026.11.29-429-4bd534a8');
    expect(checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8')).toEqual({ issues: [], warnings: [] });
    expect(checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-436-a4a82ca6')).toEqual({ issues: [], warnings: [] });
  });

  it('finds a dsl-ui hoisted in a parent folder (monorepo)', () => {
    install(root, '2026.11.29-434-7852a431');
    expect(installedDslUiVersion(path.join(root, 'mod'))?.version).toBe('2026.11.29-434-7852a431');
    expect(checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8').issues).toHaveLength(1);
  });

  it('says so when a version cannot be compared (never passes silently)', () => {
    install(path.join(root, 'mod'), '1.2.3');
    const [issue] = checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8').issues;
    expect(issue?.problem).toContain('cannot compare');
  });

  it('has nothing to compare when the module does not depend on dsl-ui', () => {
    expect(checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8')).toEqual({ issues: [], warnings: [] });
  });

  it('skips the comparison, with a note, when dsl-ui is linked from its source (a workspace with the placeholder version 0.1.0)', () => {
    // The real folder of the package is outside any node_modules; node_modules/@wadeck-app/dsl-ui is a link to it.
    const source = path.join(root, 'packages', 'dsl-ui');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: '@wadeck-app/dsl-ui', version: '0.1.0' }));
    fs.mkdirSync(path.join(root, 'node_modules', '@wadeck-app'), { recursive: true });
    fs.symlinkSync(source, path.join(root, 'node_modules', '@wadeck-app', 'dsl-ui'), 'junction');
    const result = checkDslUiVersion(path.join(root, 'mod'), '2026.11.29-429-4bd534a8');
    expect(result.issues).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('linked from its source');
    expect(result.warnings[0]).toContain('0.1.0');
    expect(installedDslUiVersion(path.join(root, 'mod'))?.linked).toBe(true);
  });
});
