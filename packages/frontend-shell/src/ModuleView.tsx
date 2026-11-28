import React from 'react';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import { appRegistry } from './registry.js';
import { useFetcher } from './fetcherContext.js';

// The one place a module view (page, dashboard widget, navbar/overlay widget) is run: the shared registry and the fetcher in effect (the real
// one, or the one of the scenario a page runs on: see fetcherContext.tsx).
// The feedback of its actions (success, failure) goes through the NotifierProvider mounted once in App (ShellNotifier).
export function ModuleView({ rawYaml }: { rawYaml: string }): React.ReactElement {
  const fetcher = useFetcher();
  return <GenericPageRunner yamlText={rawYaml} registry={appRegistry} fetcher={fetcher} />;
}
