import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PinPromptHost } from './auth/PinPromptHost.js';
import { AbExperiments, NativeControlGuard, RouterProvider, ToastProvider, useConfirmDialog } from '@wadeck-app/dsl-ui';
import { ConfirmProvider } from '@wadeck-app/dsl-renderer';
import { ScenariosEnabledContext } from './scenarios/ScenariosEnabled.js';
import { AbTestsPage } from './AbTestsPage.js';
import { ModulesPage } from './ModulesPage.js';
import { AbTestsSeenRecorder } from './abTestsSeen.js';
import { PaletteApplier } from './theme/PaletteApplier.js';
import { DensityApplier } from './theme/DensityApplier.js';
import { SurfaceDepthApplier } from './theme/SurfaceDepthApplier.js';
import { Dashboard } from './Dashboard.js';
import { ModuleIndex } from './ModuleIndex.js';
import { ModulePage } from './ModulePage.js';
import { NotFound } from './NotFound.js';
import { useShellSettings, type ShellSettings } from './useShellSettings.js';
import { DateSettingsProvider } from './dates/DateFormatContext.js';
import { OverlayWidgets } from './OverlayWidgets.js';
import { ShellNotifier } from './ShellNotifier.js';
import { ShellFreshness } from './useShellFreshness.js';
import { ServerLinkNotice } from './ServerLinkNotice.js';
import { AlertStack } from './alerts/AlertStack.js';
import { modulePagePath } from './modulePaths.js';
import { useModules } from './useModules.js';
import { ModuleLibsProvider, useModuleLibs } from './useModuleLibs.js';
import { UnknownComponentHost } from './UnknownComponentHost.js';
import { useModuleFonts } from './moduleFonts.js';
import { AppLayout } from './layout/AppLayout.js';
import { InstanceNotice, InstanceProvider } from './instance/useInstance.js';
import { InstanceTitle } from './instance/InstanceTitle.js';
import { navModulesFor } from './layout/navModel.js';
import type { FailedModuleSummary, LoadedModuleSummary } from './types.js';
// Registers the NestedPage node served for a contribution that runs its own sources (NestedPage.tsx).
import './NestedPage.js';

const NO_MODULES: LoadedModuleSummary[] = [];

// Navigation chrome around the page content. No A/B test is open right now; to start one, render the dev-only `AbDock`
// here with the test (see the A/B testing rule in the project CLAUDE.md).
function AppFrame({ modules, failed, standalone, children }: { modules: LoadedModuleSummary[]; failed: FailedModuleSummary[]; standalone: ShellSettings['standalone']; children: React.ReactNode }): React.ReactElement {
  return (
    <>
      <AppLayout modules={modules} navModules={navModulesFor(modules)} failed={failed} standalone={standalone ?? undefined}>
        {children}
      </AppLayout>
      <OverlayWidgets modules={modules} />
    </>
  );
}

// "/" of a standalone application: the first page the module adds to the menu. Said clearly when there is none.
function StandaloneHome({ modules, moduleId, loaded }: { modules: LoadedModuleSummary[]; moduleId: string; loaded: boolean }): React.ReactElement {
  const first = navModulesFor(modules).find((m) => m.id === moduleId)?.pages[0];
  if (first !== undefined) {
    return <Navigate to={first.routePath} replace />;
  }
  if (!loaded) {
    return <p className="p-4 text-muted">Loading...</p>;
  }
  return (
    <p role="alert" className="p-4 text-danger">
      This application is the module "{moduleId}" but it adds no page to the menu (or it is not loaded: see the errors above). Add a page with "slot": "nav" to its manifest, or fix the module.
    </p>
  );
}

export default function App(): React.ReactElement {
  const { data, error } = useModules();
  const { abTests, scenarios, standalone } = useShellSettings();
  // The mock backends the modules ship are loaded in development (Vite dev server) or when app-core was started with `--scenarios`, never otherwise.
  const developing = import.meta.env.MODE === 'development';
  const scenariosOn = scenarios || developing;
  const modules = data?.modules ?? NO_MODULES;
  const failedModules = data?.failed ?? [];
  // A refused update is not a module that is down: its previous version still serves the users (`stillRunning`, set by the server).
  const refusedUpdates = failedModules.filter((f) => f.stillRunning !== undefined && f.cause !== 'stale');
  // A stale module runs from the copy the server kept of its last good load: its registered manifest is gone.
  const staleModules = failedModules.filter((f) => f.cause === 'stale');
  const downModules = failedModules.filter((f) => f.stillRunning === undefined);
  const libStatuses = useModuleLibs(modules);
  useModuleFonts(modules);
  // The question of an action's `confirm` is asked in a dialog of dsl-ui (it follows the theme), not by the browser's native confirm.
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const libErrors = Object.entries(libStatuses).flatMap(([id, status]) => (status.state === 'error' ? [{ id, message: status.message }] : []));

  // Pages that declare a `path` get their own route (so `$route.<param>` reaches the view);
  // derived from the module list, they disappear when the module is unloaded.
  const pageRoutes = modules.flatMap((m) =>
    m.extensionPoints.flatMap((ep) => (ep.kind === 'page' && ep.path !== undefined ? [{ moduleId: m.id, path: ep.path }] : [])),
  );

  return (
    <BrowserRouter>
      {/* What tells this app-core from another (dev from prod): instance.json, read from /api/instance. */}
      <InstanceProvider>
      {/* The one formatter of dates and times, from the user's settings: every date of the app goes through it. */}
      <DateSettingsProvider>
      {/* Provides UrlParamContext/RouterContext: module views bind components to URL params (e.g. Pagination `urlParam`). */}
      {/* The one A/B dock (development builds, or `serve --ab-tests`): the shell's own tests and the AbTest nodes of module views share it. */}
      {/* Not `enabled={false}`: that would switch the dock off in development too. */}
      {/* `viewTests`: the AbTest nodes of module views get a row only where A/B tests are on (development, or `--ab-tests`): `--scenarios` alone shows the Scenario rows and nothing else. */}
      <AbExperiments enabled={abTests || scenarios ? true : undefined} viewTests={abTests || developing}>
      {/* Keeps where each A/B test was seen (dock on), for the A/B tests page. */}
      <AbTestsSeenRecorder />
      {/* The stored dark palette, put on <html> for the whole app (the picker is next to the theme button). */}
      <PaletteApplier />
      <SurfaceDepthApplier />
      <DensityApplier />
      {/* The prefix of instance.json on every document title. */}
      <InstanceTitle />
      {/* Development guard: a native control (button, input...) with unreadable text on its background is named in the console, with the component to use. */}
      <NativeControlGuard enabled={developing || abTests || scenarios} />
      <ScenariosEnabledContext.Provider value={scenariosOn}>
      <RouterProvider>
        <ToastProvider>
          <ConfirmProvider confirm={confirm}>
          {/* The outcome of every module action (row/batch actions, forms, brains) is shown as a toast. */}
          <ShellNotifier>
          {/* The one dialog that asks the PIN when a sensitive action needs it (the fetcher calls it). */}
          <PinPromptHost />
          {/* A tab that outlives an app-core update notices it and reloads (shellFreshness.ts). */}
          <ShellFreshness />
          {/* The shell waits for app-core while it restarts (fetchRetry.ts, serverLink.ts). */}
          <ServerLinkNotice />
          {/* The floating alerts the modules push (@wadeck-app/app-core-sdk/alerts): one corner, one stack, owned by the shell. */}
          <AlertStack />
          <ModuleLibsProvider value={libStatuses}>
            <UnknownComponentHost listed={modules.map((m) => m.id)}>
            <AppFrame modules={modules} failed={failedModules} standalone={standalone}>
              <InstanceNotice />
              {/* A failed poll with a list in hand is no red error: the last list stays and the notice of the server link (yellow) says app-core is awaited. */}
              {error && data === undefined ? (
                <p role="alert" className="px-4 py-3 text-danger">
                  Failed to load modules: {String(error)}
                </p>
              ) : null}
              {downModules.length > 0 ? (
                <div role="alert" className="px-4 py-3 text-danger">
                  <p>Modules that failed to load (fix them, re-register, or unregister):</p>
                  <ul className="list-disc pl-6">
                    {downModules.map((f) => (
                      <li key={f.id}>
                        <strong>{f.id}</strong>: {f.error}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {staleModules.length > 0 ? (
                <div role="note" className="px-4 py-3 text-warning">
                  <p>These modules run from the kept copy of their last good load, their registered manifest is gone:</p>
                  <ul className="list-disc pl-6">
                    {staleModules.map((f) => (
                      <li key={f.id}>
                        <strong>{f.id}</strong> kept {f.stillRunning}: {f.error} Register it again with the path of its current manifest.
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {refusedUpdates.length > 0 ? (
                <div role="status" className="px-4 py-3 text-warning">
                  <p>A newer build was refused, the previous version keeps running:</p>
                  <ul className="list-disc pl-6">
                    {refusedUpdates.map((f) => (
                      <li key={f.id}>
                        <strong>{f.id}</strong> {f.stillRunning}: {f.error}{' '}
                        {f.cause === 'shared' || f.cause === 'requirement' ? 'It is tried again by itself when this changes.' : 'Fix it and register it again.'}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {libErrors.length > 0 ? (
                <div role="alert" className="px-4 py-3 text-danger">
                  <p>Components that failed to load in the browser:</p>
                  <ul className="list-disc pl-6">
                    {libErrors.map((lib) => (
                      <li key={lib.id}>{lib.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <Routes>
                {standalone === null ? (
                  <>
                    <Route path="/" element={<Dashboard modules={modules} />} />
                    <Route path="/ab-tests" element={<AbTestsPage modules={modules} />} />
                    <Route path="/modules-overview" element={<ModulesPage modules={modules} failed={failedModules} />} />
                  </>
                ) : (
                  // No dashboard: the address "/" opens the first page of the module.
                  <Route path="/" element={<StandaloneHome modules={modules} moduleId={standalone.moduleId} loaded={data !== undefined} />} />
                )}
                {pageRoutes.map((r) => (
                  <Route
                    key={`${r.moduleId}${r.path}`}
                    path={modulePagePath(r.moduleId, r.path)}
                    element={<ModulePage modules={modules} target={r} />}
                  />
                ))}
                <Route path="/modules/:moduleId/:index" element={<ModulePage modules={modules} />} />
                <Route path="/modules/:moduleId" element={<ModuleIndex modules={modules} />} />
                <Route path="/modules" element={<Navigate to="/modules-overview" replace />} />
                <Route path="*" element={<NotFound reason="the module may have been unloaded" />} />
              </Routes>
            </AppFrame>
            </UnknownComponentHost>
          </ModuleLibsProvider>
          </ShellNotifier>
          {confirmDialog}
          </ConfirmProvider>
        </ToastProvider>
      </RouterProvider>
      </ScenariosEnabledContext.Provider>
      </AbExperiments>
      </DateSettingsProvider>
      </InstanceProvider>
    </BrowserRouter>
  );
}
