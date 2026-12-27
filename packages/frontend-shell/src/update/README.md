# update

What is installed and how fresh it is: the update control of the top bar, the versions list, and the check that an open tab runs the build the server serves.

- `UpdateControl.tsx`: the top bar control (self-update state, "Restart now").
- `VersionsMenu.tsx`, `VersionRow.tsx`, `AppCoreVersionRow.tsx`: read-only list of app-core, loaded and failed modules, and the shared libraries.
- `useBuildInfo.ts`: reads `build-info.json` (what the served frontend was built with), once per page load.
- `shellFreshness.ts`, `useShellFreshness.tsx`: notices that app-core was updated under an open tab and shows the notice.
