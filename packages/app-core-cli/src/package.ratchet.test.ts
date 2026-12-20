import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { packageModule } from './package.js';
import { BASE_MANIFEST, DSL_COMPONENT_FILES, makeModule, removeModule } from './test-helpers/makeModule.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    removeModule(dir);
  }
});

function forkWith(count: number): string {
  const selects = Array.from({ length: count }, () => '      <select />').join('\n');
  const block = ['/**', ' * @fork', ' * @upstream none', ' * @lacks nothing in dsl-ui draws this', ' * @considered Text', ' */'].join('\n');
  return `${block}\nexport function Fork() {\n  return (\n    <div>\n${selects}\n    </div>\n  );\n}\n`;
}

async function packaged(id: string, count: number): Promise<{ checked: Record<string, unknown> }> {
  const dir = makeModule({ ...DSL_COMPONENT_FILES, 'manifest.json': JSON.stringify({ ...BASE_MANIFEST, id, dslLib: { shared: { react: '^19' } } }), 'src/dsl-forks/Fork.tsx': forkWith(count) });
  dirs.push(dir);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'app-core-cli-ratchet-out-'));
  dirs.push(out);
  const result = await packageModule({ moduleDir: dir, outDir: path.join(out, 'dist-module'), version: '1.0.0', cliVersion: '2026.12.20-400-d9211728', today: new Date('2026-12-20T10:00:00Z') });
  return JSON.parse(fs.readFileSync(result.manifestPath, 'utf8')) as { checked: Record<string, unknown> };
}

describe('packageModule: the ratchet of fork-native-controls', () => {
  it('writes the count in checked.ratcheted for a module under its baseline', async () => {
    expect((await packaged('task', 4)).checked).toEqual({ cli: '2026.12.20-400-d9211728', layerFindings: 0, ratcheted: { 'fork-native-controls': 4 } });
  });

  it('writes no ratcheted when there is no finding of the rule', async () => {
    expect((await packaged('task', 0)).checked).toEqual({ cli: '2026.12.20-400-d9211728', layerFindings: 0 });
  });

  it('refuses to package a module with no baseline that has the finding', async () => {
    await expect(packaged('other', 1)).rejects.toThrow('fork-native-controls');
  });
});
