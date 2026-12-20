import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { packageModule } from './package.js';
import { DSL_COMPONENT_FILES, makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

// Generated entries carry their known keys behind a NODE_ENV test (stripped to [] in production): the same shape here.
const INDEX = "import { Hello } from './Hello.js';\nexport default [{ name: 'Hello', component: Hello, knownKeys: process.env.NODE_ENV === 'production' ? [] : ['who'] }];\n";

async function lib(options: { development?: boolean }): Promise<string> {
  const dir = makeModule({ ...DSL_COMPONENT_FILES, 'src/dsl-components/index.ts': INDEX });
  dirs.push(dir);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-devlib-out-'));
  dirs.push(out);
  await packageModule({ moduleDir: dir, outDir: path.join(out, 'dist-module'), version: '1.0.0', ...options });
  return fs.readFileSync(path.join(out, 'dist-module', 'dsl-lib', 'entries.mjs'), 'utf8');
}

describe('packageModule: a lib built for the dev app-core', () => {
  it('keeps the known keys of its entries (development build), while the default build strips them', async () => {
    expect(await lib({})).not.toContain('"who"');
    expect(await lib({ development: true })).toContain('"who"');
  });
});
