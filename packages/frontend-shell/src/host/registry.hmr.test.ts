import { describe, expect, it, vi } from 'vitest';

// A dev-server hot update re-evaluates registry.ts: the components the modules registered at runtime must survive it, or every page says "has no
// component" for a module whose lib is "ready" (its status lives in React state, which the update does not clear).
describe('registry across a re-evaluation of the module (Vite HMR)', () => {
  // Imports registry.js twice, and it pulls every dsl-ui component: over 5 s when the other test files load at the same time (timed out in 3 full runs).
  it('keeps the components of the modules', { timeout: 60_000 }, async () => {
    vi.resetModules();
    const first = await import('./registry.js');
    first.registerModuleEntries('m1', [{ name: 'Chip', render: () => null } as never]);
    vi.resetModules();
    const second = await import('./registry.js');
    expect(second.appRegistry['m1:Chip']).toBeDefined();
    expect(second.moduleComponentCount('m1')).toBe(1);
    second.unregisterModuleEntries('m1');
    expect(second.appRegistry['m1:Chip']).toBeUndefined();
  });
});
