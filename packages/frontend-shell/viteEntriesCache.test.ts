import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Plugin } from 'vite';
import { cachedEntriesGenerator } from './viteEntriesCache.mjs';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function setup(): { root: string; component: string; output: string; start: () => void; runs: () => number } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'entries-cache-'));
  roots.push(root);
  const write = (file: string, content: string): string => {
    const full = path.join(root, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    return full;
  };
  write('node_modules/@wadeck-app/dsl-ui/package.json', '{"version":"1"}');
  write('node_modules/@wadeck-app/dsl-renderer/package.json', '{"version":"1"}');
  const component = write('node_modules/@wadeck-app/dsl-ui/src/components/A.tsx', 'a');
  const appRoot = path.join(root, 'app');
  const output = path.join(appRoot, 'src', 'generated', 'entries.tsx');
  let count = 0;
  const fake = {
    name: 'fake',
    configResolved: () => undefined,
    buildStart: () => {
      count++;
      write('app/src/generated/entries.tsx', 'generated');
    },
  } as unknown as Plugin;
  const plugin = cachedEntriesGenerator(fake, { repoRoot: root, log: () => undefined }) as unknown as { configResolved: (c: { root: string }) => void; buildStart: () => void };
  plugin.configResolved({ root: appRoot });
  return { root, component, output, start: () => plugin.buildStart(), runs: () => count };
}

describe('cachedEntriesGenerator', () => {
  it('generates once, then again only when a component file or the output changed', () => {
    const s = setup();
    s.start();
    s.start();
    expect(s.runs()).toBe(1);
    fs.writeFileSync(s.component, 'changed');
    s.start();
    expect(s.runs()).toBe(2);
    fs.writeFileSync(s.output, 'edited by hand');
    s.start();
    expect(s.runs()).toBe(3);
  });

  it('always generates when a dsl.config.yaml adds component folders', () => {
    const s = setup();
    fs.mkdirSync(path.join(s.root, 'app'), { recursive: true });
    fs.writeFileSync(path.join(s.root, 'app', 'dsl.config.yaml'), '');
    s.start();
    s.start();
    expect(s.runs()).toBe(2);
  });
});
