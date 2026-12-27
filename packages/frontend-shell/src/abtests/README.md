# abtests

The A/B test dock of the shell and the "A/B tests" page that lists the tests the installed modules declare.

- `AbTestsPage.tsx`, `AbTestsSection.tsx`: the page and its section (count of tests of all modules).
- `abTestsView.ts`: the page written like a module page (see `ShellPage`), data from the shell.
- `useAbTestInventory.ts`: reads `GET /api/ab-tests`.
- `abTestPlaces.ts`: where to go to see a test that lives in an extension point of a module.
- `abTestsSeen.tsx`: where each test was seen in this browser (the dock registers the page it is on).
- `useDockTests.ts`: puts the shell's own tests in the single dock of `<AbExperiments>`.
