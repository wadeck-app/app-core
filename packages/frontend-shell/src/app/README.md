# app

The root of the shell: the router, the frame around the pages, and what every page needs.

- `App.tsx`: providers, routes, module pages, the `NestedPage` node (the `App.*.test.tsx` files mount it per scenario: auth, layout, routes, widgets, standalone, scenarios, A/B tests, host contexts).
- `AppFrame.tsx`: navigation chrome around the page content.
- `ShellPage.tsx`: a page of the app itself (Modules, A/B tests) run like a module page.
- `StandaloneHome.tsx`: "/" of a standalone application.
- `NotFound.tsx`: the one "not found" for every route the shell cannot serve.
- `PageErrorBoundary.tsx`: keeps a page that throws from blanking the whole app.
- `ShellNotifier.tsx`: toasts for failed actions and sources.
- `useShellSettings.ts`: the flags the server was started with (A/B dock, standalone).
