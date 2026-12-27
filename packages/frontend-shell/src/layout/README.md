# layout

The frame around the pages: top bar, side menu, trail, third-level tabs and the indicators next to entries. Adapts the module model and the router to dsl-ui's `AppShell`.

- `AppLayout.tsx`, `AppLayoutBody.tsx`: the layout (tabs per module, side menu, trail, tabs); tests are the `AppLayout.*.test.tsx` files.
- `types.ts`: props of the layout.
- `navModel.ts`: pages and modules of the menu from the loaded modules (`navModel.test.ts`).
- `navHelpers.ts`: the crumbs of the trail and the module prefix trimmed from labels (`navHelpers.test.ts`).
- `tertiaryModel.ts`: the third-level tabs of a page from the `tab` declarations of the modules (`tertiary.test.tsx`).
- `TrailRow.tsx`: sticky row with the trail and the page's header, merged.
- `Breadcrumb.tsx`: the trail as nested pages.
- `TertiaryTabs.tsx`: the third-level tabs in the "rail" look.
- `TopBarActions.tsx`: right-aligned controls of the top bar, folded into "More actions" on a narrow window (`TopBarActions.test.tsx`, `narrow.test.tsx`).
- `TopBarPopover.tsx`: icon button of the top bar that opens a popover (`TopBarPopover.test.tsx`, `topBarIcons.test.tsx`).
- `NavSettings.tsx`: dialog to reorder and hide module tabs.
- `Logo.tsx`: initials of a module on the color of its id (`Logo.test.tsx`).
- `indicator.ts`: words and checks of indicators, a copy of `server/src/manifest/indicator.ts` kept equal by a test (`indicator.test.tsx`).
- `indicatorBus.ts`: the window is the bus for indicators and hidden entries set by a page.
- `useIndicators.ts`: reads the indicators from the module routes, with refresh.
- `useMenuCollapsed.ts`: whether the user hid the side menu of a page, per browser.
- `useNarrowBar.ts`: whether the window is below the narrow-bar width.
- `usePublishedHeight.ts`: publishes the height of the sticky sub-bar on `<html>` (`usePublishedHeight.test.tsx`).
- `useTabOrder.ts`: the module tab order the user chose.
- `testFixtures.ts`: five modules with a realistic number of pages, for the tests.
