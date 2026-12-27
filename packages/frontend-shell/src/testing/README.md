# testing

Test support shared by the shell's tests. Not shipped: `tsconfig.json` leaves the setup file out of the build.

- `test-setup.ts`: vitest setup file (`vitest.config.ts`): jest-dom matchers, jsdom stubs (`matchMedia`, canvas).
- `testSettle.ts`: `settle()`, lets scheduled timers run before an assertion that something did NOT happen.
