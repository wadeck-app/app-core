# layout/trail

The sticky row under the top bar: the trail merged with the page's header, and the third-level tabs.

- `TrailRow.tsx`: sticky row with the trail and the page's header, merged.
- `Breadcrumb.tsx`: the trail as nested pages.
- `navHelpers.ts`: the crumbs of the trail and the module prefix trimmed from labels (`navHelpers.test.ts`).
- `TertiaryTabs.tsx`: the third-level tabs in the "rail" look.
- `tertiaryModel.ts`: the third-level tabs of a page from the `tab` declarations of the modules (`tertiary.test.tsx`).
- `useCrumbLabels.ts`: the names the modules give to what a page shows (manifest `crumb`, `useCrumbLabels.test.tsx`).
- `usePublishedHeight.ts`: publishes the height of the sticky sub-bar on `<html>` (`usePublishedHeight.test.tsx`).
