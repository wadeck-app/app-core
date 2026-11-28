import React, { useCallback } from 'react';
import { GenericPageRunner, type LoadFailure } from '@wadeck-app/dsl-renderer';
import { appRegistry } from './registry.js';
import { useFetcher } from './fetcherContext.js';

// A page that reads the error of a source itself (`$ctx.$sourceErrors.<source>`, to show its own inline notice) gets no second, generic
// "Could not load the data" toast for that source. A page that does not read it keeps the toast: no failure is ever left unseen.
export function pageReadsSourceError(rawYaml: string, source: string | undefined): boolean {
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
  const shouldNotifyLoadFailure = useCallback((failure: LoadFailure) => !pageReadsSourceError(rawYaml, failure.source), [rawYaml]);
  return <GenericPageRunner yamlText={rawYaml} registry={appRegistry} fetcher={fetcher} shouldNotifyLoadFailure={shouldNotifyLoadFailure} />;
}
