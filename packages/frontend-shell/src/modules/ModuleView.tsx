import React, { useCallback, useMemo } from 'react';
import { GenericPageRunner, type LoadFailure } from '@wadeck-app/dsl-renderer';
import { useRegistrySnapshot } from '../host/useModuleLibs.js';
import { useFetcher } from '../http/fetcherContext.js';
import { createHttpSourceType } from '../sources/httpSourceType.js';
import { createSseSourceType } from '../sources/sseSourceType.js';
import { fetcher as realFetcher } from '../http/fetcher.js';
import { useActionTypes } from '../actions/useActionTypes.js';

// A page that reads the error of a source itself (`$ctx.$sourceErrors.<source>`, to show its own inline notice) gets no second, generic
// "Could not load the data" toast for that source; so does a page that hands the whole `$ctx.$sourceErrors` to a component (that component
// answers for every source). A page that does not read it keeps the toast: no failure is ever left unseen.
export function pageReadsSourceError(rawYaml: string, source: string | undefined): boolean {
  // The whole object, not followed by a key.
  if (/\$sourceErrors(?![A-Za-z0-9_.[])/.test(rawYaml)) {
    return true;
  }
  if (source === undefined) {
    return false;
  }
  const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\$sourceErrors(\\.|\\[['"]?)${escaped}(?![A-Za-z0-9_])`).test(rawYaml);
}

// The one place a module view (page, dashboard widget, navbar/overlay widget) is run: the shared registry and the fetcher in effect (the real
// one, or the one of the scenario a page runs on: see fetcherContext.tsx).
// The feedback of its actions (success, failure) goes through the NotifierProvider mounted once in App (ShellNotifier).
export function ModuleView({ rawYaml }: { rawYaml: string }): React.ReactElement {
  const fetcher = useFetcher();
  // A new object when a lib changes: the tree is rendered again, the sources are kept (useRegistrySnapshot).
  const registry = useRegistrySnapshot();
  const shouldNotifyLoadFailure = useCallback((failure: LoadFailure) => !pageReadsSourceError(rawYaml, failure.source), [rawYaml]);
  // One `http` source type per fetcher in effect: a scenario's fetcher serves the sources of its page, and the type keeps its cache and warnings per fetcher.
  // Another fetcher is a scenario's: it cannot mock an event stream, and the real one must not show through.
  const sourceTypes = useMemo(
    () => ({
      http: createHttpSourceType(fetcher),
      sse: createSseSourceType(fetcher === realFetcher ? {} : { unavailable: 'a scenario cannot mock an event stream, leave the scenario to see it.' }),
    }),
    [fetcher],
  );
  // Same for the action types (`http`, `get`, `navigate`): they send through the fetcher in effect and navigate with the shell router.
  const actionTypes = useActionTypes();
  return <GenericPageRunner yamlText={rawYaml} registry={registry} shouldNotifyLoadFailure={shouldNotifyLoadFailure} sourceTypes={sourceTypes} actionTypes={actionTypes} />;
}
