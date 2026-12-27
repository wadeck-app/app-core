# layout

The frame around the pages: top bar, side menu, trail, third-level tabs and the indicators next to entries. Adapts the module model and the router to dsl-ui's `AppShell`.

- `AppLayout.tsx`, `AppLayoutBody.tsx`: the layout (tabs per module, side menu, trail, tabs); tests are the `AppLayout.*.test.tsx` files.
- `types.ts`: props of the layout.
- `testFixtures.ts`: five modules with a realistic number of pages, for the tests.
- `menu/`: side menu model, logo, collapse and tab order.
- `trail/`: sticky trail row, crumbs, third-level tabs, published sub-bar height.
- `topbar/`: top bar controls and popover, narrow-bar folding.
- `indicators/`: indicator words, bus and reading from the module routes.
