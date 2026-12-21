import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyInstanceCopy, planInstanceCopy } from './instanceCopy.js';

const dirs: string[] = [];
function setup(): { from: string; to: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-instcopy-'));
  dirs.push(root);
  const from = path.join(root, 'app-core');
  const to = path.join(root, 'app-core-dev');
  fs.mkdirSync(from);
  fs.mkdirSync(to);
  return { from, to };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
const put = (dir: string, file: string, text = 'x'): void => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
const read = (dir: string, file: string): string => fs.readFileSync(path.join(dir, file), 'utf8');
const actions = (plan: ReturnType<typeof planInstanceCopy>): string[] => plan.items.map((i) => `${i.action} ${i.what}`);

describe('planInstanceCopy', () => {
  it('copies what the target lacks: module registrations, module data (with its state), the PIN', () => {
    const { from, to } = setup();
    put(from, 'modules/flow.json', '{"id":"flow"}');
    put(from, 'data/flow/a.json');
    put(from, 'state/flow.json');
    put(from, 'auth.json');
    put(from, 'auth-secret');
    expect(actions(planInstanceCopy(from, to))).toEqual(expect.arrayContaining(['copy registration of module flow', 'copy data of module flow', 'copy PIN and auth secret']));
  });

  it('never copies what belongs to a running instance (port file, cli token, sessions, logs, instance settings, local installs)', () => {
    const { from, to } = setup();
    for (const f of ['server.port.json', 'cli-token', 'auth-sessions.json', 'instance.json', 'local-installs/x.json', 'logs/a.log']) {
      put(from, f);
    }
    expect(planInstanceCopy(from, to).items).toEqual([]);
  });

  it('keeps what the dev already has (its own registration, its own data, its PIN) and says why', () => {
    const { from, to } = setup();
    put(from, 'modules/task.json', '{"id":"task","prod":1}');
    put(to, 'modules/task.json', '{"id":"task","dev":1}');
    put(from, 'data/task/a.json');
    put(to, 'data/task/b.json');
    put(from, 'auth.json');
    put(to, 'auth.json');
    const plan = planInstanceCopy(from, to);
    expect(actions(plan)).toEqual(['keep registration of module task', 'keep data of module task', 'keep PIN and auth secret']);
    expect(plan.items.every((i) => i.reason.length > 0)).toBe(true);
  });

  it('a module whose data the dev reads from prod (data-links.json) gets a copy of it, and the link is dropped', () => {
    const { from, to } = setup();
    put(from, 'data/agent-manager/user-state.json', '{"groups":1}');
    put(to, 'data-links.json', JSON.stringify({ 'agent-manager': 'prod', other: 'prod' }));
    const plan = planInstanceCopy(from, to);
    expect(actions(plan)).toEqual(['copy data of module agent-manager (replaces the link to prod)']);
  });
});

describe('applyInstanceCopy', () => {
  it('backs the dev folder up first, copies, and leaves the prod folder untouched', () => {
    const { from, to } = setup();
    put(from, 'modules/flow.json', '{"id":"flow"}');
    put(from, 'data/flow/a.json', 'A');
    put(to, 'modules/task.json', 'dev-task');
    const result = applyInstanceCopy(from, to, { now: new Date('2026-12-21T10:00:00Z'), isRunning: () => false });
    expect(read(to, 'modules/flow.json')).toBe('{"id":"flow"}');
    expect(read(to, 'data/flow/a.json')).toBe('A');
    expect(read(result.backupDir, 'modules/task.json')).toBe('dev-task');
    expect(result.backupDir).toContain('app-core-dev.backup-2026-12-21T10-00-00');
    expect(read(from, 'modules/flow.json')).toBe('{"id":"flow"}');
  });

  it('materializes a linked module: copies the prod data into the dev folder and removes the link entry only', () => {
    const { from, to } = setup();
    put(from, 'data/agent-manager/user-state.json', 'G');
    put(to, 'data-links.json', JSON.stringify({ 'agent-manager': 'prod', other: 'prod' }));
    applyInstanceCopy(from, to, { now: new Date(), isRunning: () => false });
    expect(read(to, 'data/agent-manager/user-state.json')).toBe('G');
    expect(JSON.parse(read(to, 'data-links.json'))).toEqual({ other: 'prod' });
  });

  it('refuses while a server of either side runs (a concurrent writer), naming it and what to do', () => {
    const { from, to } = setup();
    put(from, 'modules/flow.json');
    expect(() => applyInstanceCopy(from, to, { now: new Date(), isRunning: (dir) => dir === from })).toThrow(/app-core of .*is running.*Stop it/s);
    expect(fs.existsSync(path.join(to, 'modules', 'flow.json'))).toBe(false);
  });

  it('fails clearly when the source folder does not exist', () => {
    const { to } = setup();
    expect(() => planInstanceCopy(path.join(to, '..', 'nope'), to)).toThrow(/does not exist/);
  });
});
