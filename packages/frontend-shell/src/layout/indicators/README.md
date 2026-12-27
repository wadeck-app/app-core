# layout/indicators

The numbers and icons next to a menu entry or a tab.

- `indicator.ts`: words and checks of indicators, a copy of `server/src/manifest/indicator.ts` kept equal by a test (`indicator.test.tsx`).
- `indicatorBus.ts`: the window is the bus for indicators and hidden entries set by a page.
- `useIndicators.ts`: reads the indicators from the module routes, with refresh.
