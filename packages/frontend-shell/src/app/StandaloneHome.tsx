import React from 'react';
import { Navigate } from 'react-router-dom';
import { navModulesFor } from '../layout/menu/navModel.js';
import type { LoadedModuleSummary } from '../modules/types.js';

// "/" of a standalone application: the first page the module adds to the menu. Said clearly when there is none.
export function StandaloneHome({ modules, moduleId, loaded }: { modules: LoadedModuleSummary[]; moduleId: string; loaded: boolean }): React.ReactElement {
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
