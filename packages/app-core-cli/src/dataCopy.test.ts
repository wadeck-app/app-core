import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { copyModuleData } from './dataCopy.js';

const dirs: string[] = [];
function setup(): { from: string; to: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-datacopy-'));
  dirs.push(root);
  return { from: path.join(root, 'prod'), to: path.join(root, 'dev') };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
const put = (configDir: string, file: string, text: string): void => {
  const target = path.join(configDir, 'data', 'agent-manager', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
};

describe('copyModuleData', () => {
  it('copies the data folder of a module from one config dir to the other, nested files included', () => {
    const { from, to } = setup();
    put(from, 'user-state.json', '{"groups":["Focus"]}');
    put(from, 'sub/x.txt', 'x');
    const result = copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: to, force: false });
    expect(result.files).toBe(2);
    expect(fs.readFileSync(path.join(to, 'data', 'agent-manager', 'user-state.json'), 'utf8')).toBe('{"groups":["Focus"]}');
    expect(fs.readFileSync(path.join(to, 'data', 'agent-manager', 'sub', 'x.txt'), 'utf8')).toBe('x');
  });

  it('leaves the source untouched', () => {
    const { from, to } = setup();
    put(from, 'a.json', '1');
    copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: to, force: false });
    expect(fs.readFileSync(path.join(from, 'data', 'agent-manager', 'a.json'), 'utf8')).toBe('1');
  });

  it('refuses to overwrite data that is already there, naming --force', () => {
    const { from, to } = setup();
    put(from, 'a.json', '1');
    put(to, 'a.json', 'mine');
    expect(() => copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: to, force: false })).toThrow(/already has data.*--force/s);
    expect(fs.readFileSync(path.join(to, 'data', 'agent-manager', 'a.json'), 'utf8')).toBe('mine');
  });

  it('replaces the data with --force (files only in the target are removed: the result is the source)', () => {
    const { from, to } = setup();
    put(from, 'a.json', '1');
    put(to, 'a.json', 'mine');
    put(to, 'old.json', 'old');
    copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: to, force: true });
    expect(fs.readFileSync(path.join(to, 'data', 'agent-manager', 'a.json'), 'utf8')).toBe('1');
    expect(fs.existsSync(path.join(to, 'data', 'agent-manager', 'old.json'))).toBe(false);
  });

  it('fails clearly when the source has no data for the module', () => {
    const { from, to } = setup();
    expect(() => copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: to, force: false })).toThrow(/no data for module "agent-manager"/);
  });

  it('refuses a module id that is not an id (no path out of the data folder)', () => {
    const { from, to } = setup();
    expect(() => copyModuleData({ moduleId: '../auth', fromConfigDir: from, toConfigDir: to, force: false })).toThrow(/not a module id/);
  });

  it('refuses the same config dir on both sides', () => {
    const { from } = setup();
    expect(() => copyModuleData({ moduleId: 'agent-manager', fromConfigDir: from, toConfigDir: from, force: false })).toThrow(/same/);
  });
});
