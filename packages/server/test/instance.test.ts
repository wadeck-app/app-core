import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildServer, type AppCoreServer } from '../src/server.js';
import { readInstance } from '../src/config/instance.js';

let root: string | undefined;
let app: AppCoreServer | undefined;

const setup = (instance?: string): string => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-instance-'));
  const cfg = path.join(root, 'cfg');
  fs.mkdirSync(cfg, { recursive: true });
  if (instance !== undefined) {
    fs.writeFileSync(path.join(cfg, 'instance.json'), instance);
  }
  return cfg;
};

afterEach(async () => {
  vi.restoreAllMocks();
  await app?.server.close();
  if (root !== undefined) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  app = undefined;
  root = undefined;
});

describe('readInstance', () => {
  it('gives the defaults when there is no file', () => {
    expect(readInstance(setup())).toEqual({ ok: true, instance: { label: 'app-core' } });
  });

  it('reads label, color and titlePrefix', () => {
    const cfg = setup('{"label":"DEV","color":"#d97706","titlePrefix":"dev"}');
    expect(readInstance(cfg)).toEqual({ ok: true, instance: { label: 'DEV', color: '#d97706', titlePrefix: 'dev' } });
  });

  it('accepts #rgb', () => {
    expect(readInstance(setup('{"color":"#fa0"}'))).toEqual({ ok: true, instance: { label: 'app-core', color: '#fa0' } });
  });

  const bad: Array<[string, string, string]> = [
    ['invalid JSON', '{nope', 'not valid JSON'],
    ['a non-object', '[1]', 'must be a JSON object'],
    ['an unknown key', '{"colour":"#fff"}', '"colour"'],
    ['an empty label', '{"label":""}', '"label"'],
    ['a long label', `{"label":"${'x'.repeat(25)}"}`, '"label"'],
    ['a non-string label', '{"label":3}', '"label"'],
    ['a long prefix', `{"titlePrefix":"${'x'.repeat(17)}"}`, '"titlePrefix"'],
    ['a named color', '{"color":"red"}', '"color"'],
    ['a 4-digit color', '{"color":"#ffff"}', '"color"'],
  ];
  for (const [name, content, mention] of bad) {
    it(`refuses ${name}, naming the file and the key`, () => {
      const cfg = setup(content);
      const result = readInstance(cfg);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain(path.join(cfg, 'instance.json'));
        expect(result.error).toContain(mention);
      }
    });
  }

  it('accepts a label of 24 and a prefix of 16 characters', () => {
    const r = readInstance(setup(`{"label":"${'x'.repeat(24)}","titlePrefix":"${'y'.repeat(16)}"}`));
    expect(r.ok).toBe(true);
  });
});

describe('GET /api/instance', () => {
  it('answers the defaults without a file', async () => {
    app = await buildServer({ configDir: setup() });
    const res = await app.server.inject({ method: 'GET', url: '/api/instance' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ label: 'app-core' });
  });

  it('reads the file on every request, no restart', async () => {
    const cfg = setup();
    app = await buildServer({ configDir: cfg });
    fs.writeFileSync(path.join(cfg, 'instance.json'), '{"label":"DEV"}');
    expect((await app.server.inject({ method: 'GET', url: '/api/instance' })).json()).toEqual({ label: 'DEV' });
    fs.writeFileSync(path.join(cfg, 'instance.json'), '{"label":"OTHER","color":"#000"}');
    expect((await app.server.inject({ method: 'GET', url: '/api/instance' })).json()).toEqual({ label: 'OTHER', color: '#000' });
  });

  it('answers 422 naming file and key on a bad file, and logs it once', async () => {
    const cfg = setup('{"color":"red"}');
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    app = await buildServer({ configDir: cfg });
    const first = await app.server.inject({ method: 'GET', url: '/api/instance' });
    await app.server.inject({ method: 'GET', url: '/api/instance' });
    expect(first.statusCode).toBe(422);
    expect(first.json().error).toBe('invalid-instance');
    expect(first.json().message).toContain(path.join(cfg, 'instance.json'));
    expect(first.json().message).toContain('"color"');
    const logged = write.mock.calls.filter((c) => String(c[0]).includes('instance.json'));
    expect(logged).toHaveLength(1);
  });
});
