import React from 'react';
import { OverlayWidgets } from '../dashboard/OverlayWidgets.js';
import { AppLayout } from '../layout/AppLayout.js';
import { navModulesFor } from '../layout/menu/navModel.js';
import type { ShellSettings } from './useShellSettings.js';
import type { FailedModuleSummary, LoadedModuleSummary } from '../modules/types.js';

// Navigation chrome around the page content. No A/B test is open right now; to start one, render the dev-only `AbDock`
// here with the test (see the A/B testing rule in the project CLAUDE.md).
export function AppFrame({ modules, failed, standalone, children }: { modules: LoadedModuleSummary[]; failed: FailedModuleSummary[]; standalone: ShellSettings['standalone']; children: React.ReactNode }): React.ReactElement {
  return (
    <>
      <AppLayout modules={modules} navModules={navModulesFor(modules)} failed={failed} standalone={standalone ?? undefined}>
        {children}
      </AppLayout>
      <OverlayWidgets modules={modules} />
    </>
  );
}
