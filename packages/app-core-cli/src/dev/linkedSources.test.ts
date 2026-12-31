import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { linkedSources } from './linkedSources.js';

let root: string;

const write = (dir: string, dependencies: Record<string, string>): string => {
  const folder = path.join(root, dir);
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ dependencies }));
  return folder;
};
// A junction on Windows needs no privilege; elsewhere the type is ignored.
const link = (name: string, target: string): void => {
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  fs.symlinkSync(target, path.join(root, 'node_modules', name), 'junction');
};

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('linkedSources', () => {
  it('follows the linked dependencies, direct and indirect, and not the installed ones', () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'linked-')));
    const mod = write('packages/mod', { lib: '*', installed: '1' });
    link('lib', write('packages/lib', { core: '*' }));
    link('core', write('packages/core', {}));
    write('node_modules/installed', {});
    expect(linkedSources(mod)).toEqual([
      { name: 'lib', dir: path.join(root, 'packages', 'lib', 'src') },
      { name: 'core', dir: path.join(root, 'packages', 'core', 'src') },
    ]);
  });
});
