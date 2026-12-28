import React from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { PageContent } from '@wadeck-app/dsl-ui';
import { ModuleView } from './ModuleView.js';
import { FreshView } from './FreshView.js';
import { NotFound } from '../app/NotFound.js';
import { PageErrorBoundary } from '../app/PageErrorBoundary.js';
import { ModuleLibGate, modulesUsedBy } from '../host/useModuleLibs.js';
import { ScenarioHost } from '../scenarios/session/ScenarioHost.js';
import { useScenariosEnabled } from '../scenarios/session/ScenariosEnabled.js';
import type { LoadedModuleSummary } from './types.js';

export interface PageTarget {
  moduleId: string;
  path: string;
}

// Renders a page extension point. Pages that declare a `path` are mounted on their own route and
// passed as `target`; the others are nav pages addressed by their (moduleId, index) route params.
// Pages use GenericPageRunner (not plain DslRenderer) so their $sources can
// fetch live data from the module's own registerRoute()-registered endpoint
// via `fetcher`. GenericPageRunner parses `rawYaml` itself -- it does not
// accept the pre-resolved `view` object (confirmed against dsl-view source).
export function ModulePage({ modules, target }: { modules: LoadedModuleSummary[]; target?: PageTarget }): React.ReactElement {
  const { moduleId: paramModuleId, index } = useParams<{ moduleId: string; index: string }>();
  const moduleId = target?.moduleId ?? paramModuleId;
  const scenariosEnabled = useScenariosEnabled();
  const { pathname } = useLocation();
  const mod = modules.find((m) => m.id === moduleId);
  const ep =
    target === undefined
      ? mod?.extensionPoints.filter((e) => e.kind === 'page' && e.slot === 'nav')[Number(index)]
      : mod?.extensionPoints.find((e) => e.kind === 'page' && e.path === target.path);

  if (mod === undefined || ep === undefined) {
    return <NotFound reason="the module may have been unloaded" />;
  }

  // Every page is mounted as this same element, and the renderer tells pages apart by their route parameters only: two
  // pages without any would share the state of the first (its $vars, its sources). The key makes each page start over.
  const pageKey = `${mod.id}:${ep.path ?? index}`;
  // The host frames every page (centered, padded). A view whose own root is a PageContent decides its width (`maxWidth`, "xl" when
  // absent): the frame then adds no cap of its own, or a `maxWidth: full` view would still stop at the frame's "xl". Any other root has
  // no width of its own and keeps the default frame.
  const viewDecidesWidth = ep.view?.['$type'] === 'PageContent';
  return (
    <ModuleLibGate moduleId={mod.id} uses={modulesUsedBy(ep.rawYaml)}>
      <PageContent maxWidth={viewDecidesWidth ? 'full' : undefined} sections={
          // A page that throws shows its error here, and the menu and the top bar stay (see PageErrorBoundary).
          // Keyed by the address: another page or entity starts untouched.
          <FreshView key={`${pageKey}:${pathname}`} moduleId={mod.id} build={mod.build} rawYaml={ep.rawYaml}>
            {(rawYaml, build) => {
              const view = <ModuleView rawYaml={rawYaml} />;
              return (
                <PageErrorBoundary key={`${pageKey}:${build}`} moduleId={mod.id} pageLabel={ep.label ?? ep.path ?? `#${index}`}>
                  {
                    // The mock backends of the module run the page instead of the real one, only in development or with `--scenarios`.
                    scenariosEnabled && mod.scenariosUrl !== undefined ? (
                      <ScenarioHost moduleId={mod.id} scenariosUrl={mod.scenariosUrl} pagePath={ep.path ?? `/nav/${index}`}>
                        {view}
                      </ScenarioHost>
                    ) : (
                      view
                    )
                  }
                </PageErrorBoundary>
              );
            }}
          </FreshView>
        }
      />
    </ModuleLibGate>
  );
}
