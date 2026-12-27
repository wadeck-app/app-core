import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_CORE_SHELL_GLOBAL, installShellApi } from './sharedGlobals.js';

// A module's bundle holds the SDK's copy of the key (`@wadeck-app/app-core-sdk/shell`) and the shell its own: they must stay equal.
describe('the shell API given to the dsl-lib components', () => {
  const constIn = (source: string, name: string): string | undefined => new RegExp(`${name} = '([^']+)'`).exec(source)?.[1];

  it('uses the key of the SDK', () => {
    const sdk = fs.readFileSync(path.join(process.cwd(), '..', 'app-core-sdk', 'src', 'shell', 'shell.ts'), 'utf8');
    expect(constIn(sdk, 'APP_CORE_SHELL_GLOBAL')).toBe('__APP_CORE_SHELL__');
    expect(APP_CORE_SHELL_GLOBAL).toBe(constIn(sdk, 'APP_CORE_SHELL_GLOBAL'));
  });

  // Installed on its own, not through ensureSharedGlobals(): that one also loads react-router-dom, whose CommonJS entry races with the
  // parallel imports under Node 24 on the CI runner.
  it('gives an elevate and a fetcher, before any module bundle is imported (what they do with and without a scenario: sharedGlobals.scenario.test.ts)', () => {
    installShellApi();
    const api = Reflect.get(globalThis, APP_CORE_SHELL_GLOBAL) as { elevate: unknown; fetcher: unknown };
    expect(typeof api.elevate).toBe('function');
    expect(typeof api.fetcher).toBe('function');
  });
});
