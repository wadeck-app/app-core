import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The page scrolls in the window (dsl-ui's AppShell is min-h-screen), so the room for the alert stack is the bottom padding of <body>.
describe('room under the page for the alert stack', () => {
  it('index.css pads the body with --alert-stack-height, 0px by default', () => {
    // Vitest runs from the package folder.
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/body\s*\{[^}]*padding-bottom:\s*var\(--alert-stack-height,\s*0px\)/);
  });
});
