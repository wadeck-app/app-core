# modules

The installed modules as the shell shows them: the module list, its types, and the pages, views and widgets a module contributes.

- `useModules.ts`: the module list (`GET /api/modules`), refreshed by server events with a polling fallback.
- `types.ts`: shape of the `/api/modules` response (used across the shell).
- `modulePaths.ts`: the home page of a module (path "/") and page addresses.
- `ModuleIndex.tsx`, `ModulePage.tsx`, `NestedPage.tsx`: `/modules/<id>`, a module page, a contribution that runs as a page of its own.
- `ModuleView.tsx`: runs a module view (sources, actions, source errors) with the shell registry.
- `FreshView.tsx`: a view whose module got a new build runs again, unless the user typed in it (then a notice and "Reload view").
- `ModuleWidgets.tsx`: widgets of one shell slot, isolated so one failing widget never blanks the shell.
- `ModulesPage.tsx`, `modulesView.ts`: the "Modules" page (what is installed and what is wrong), written like a module page.
- `UnknownComponentHost.tsx`, `MissingModuleComponent.tsx`: what a page draws for a component that is not registered.
- Tests of the whole chain: `ExtensionSlot.e2e.test.tsx` (real server), `fixtureViews.render.test.tsx` (fixture modules), `DataTableExpansion.test.tsx`.
