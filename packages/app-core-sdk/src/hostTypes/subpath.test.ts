import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('@wadeck-app/app-core-sdk/host-types (built entry)', () => {
  it('exports the factories, descriptors and helpers, and imports nothing at run time', async () => {
    const bundle = path.join(import.meta.dirname, '..', '..', 'dist', 'host-types.bundle.js');
    if (!fs.existsSync(bundle)) {
      throw new Error(`${bundle} not found: this test reads the built SDK. Run "npm run build" from the repository root first.`);
    }
    const built: Record<string, unknown> = await import(bundle);
    expect(Object.keys(built).sort()).toEqual(
      [
        'GET_ACTION',
        'HTTP_ACTION',
        'HTTP_SOURCE_KEYS',
        'NAVIGATE_ACTION',
        'SSE_SOURCE_KEYS',
        'createSseSourceType',
        'sseSourceTypeOf',
        'validateSseSource',
        'buildHttpUrl',
        'createActionTypes',
        'createHttpSourceType',
        'forgetRememberedSources',
        'httpSourceTypeOf',
        'isAppPath',
        'parseDurationMs',
        'splitMethod',
        'validateHttpSource',
      ].sort(),
    );
    expect(typeof built['createActionTypes']).toBe('function');
    const imports = [...fs.readFileSync(bundle, 'utf8').matchAll(/^import[^"']*from\s*["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(imports).toEqual([]);
  });
});
