import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveDataDir, resolveOwnDataDir } from '../src/modules/moduleState.js';

// The dev app-core can use the data folder of a module of the prod one (`<config dir>/data-links.json`: {"agent-manager": "prod"}), so the two
// instances show the same groups of agents. Without the file nothing is shared.
const dirs: string[] = [];
function setup(): { root: string; dev: string; prod: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-datalinks-'));
  dirs.push(root);
  const dev = path.join(root, 'app-core-dev');
  const prod = path.join(root, 'app-core');
  fs.mkdirSync(dev, { recursive: true });
  fs.mkdirSync(prod, { recursive: true });
  return { root, dev, prod };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveDataDir with data-links.json', () => {
  it('is the own folder when there is no file', () => {
    const { dev } = setup();
    expect(resolveDataDir(dev, 'agent-manager')).toBe(path.join(dev, 'data', 'agent-manager'));
  });

  it('points a linked module at the data folder of the other instance, and leaves the other modules alone', () => {
    const { dev, prod } = setup();
    fs.writeFileSync(path.join(dev, 'data-links.json'), JSON.stringify({ 'agent-manager': 'prod' }));
    expect(resolveDataDir(dev, 'agent-manager')).toBe(path.join(prod, 'data', 'agent-manager'));
    expect(resolveDataDir(dev, 'task')).toBe(path.join(dev, 'data', 'task'));
    expect(resolveOwnDataDir(dev, 'agent-manager')).toBe(path.join(dev, 'data', 'agent-manager'));
  });

  it.each([
    ['not JSON', '{oops', /data-links\.json.*not valid JSON/],
    ['not an object', '[]', /data-links\.json.*object/],
    ['an unknown instance', JSON.stringify({ 'agent-manager': 'staging' }), /data-links\.json.*"agent-manager".*"prod" or "dev"/],
    ['a bad module id', JSON.stringify({ '../x': 'prod' }), /data-links\.json.*"\.\.\/x".*module id/],
  ])('refuses %s with a message naming the file and the fix (no silent fallback to the own folder)', (_name, content, message) => {
    const { dev } = setup();
    fs.writeFileSync(path.join(dev, 'data-links.json'), content);
    expect(() => resolveDataDir(dev, 'agent-manager')).toThrow(message);
  });

  it('refuses a link to itself (the dev config dir linking to dev)', () => {
    const { dev } = setup();
    fs.writeFileSync(path.join(dev, 'data-links.json'), JSON.stringify({ 'agent-manager': 'dev' }));
    expect(() => resolveDataDir(dev, 'agent-manager')).toThrow(/this very instance/);
  });
});
