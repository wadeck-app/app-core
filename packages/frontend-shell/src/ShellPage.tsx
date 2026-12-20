import React, { useMemo } from 'react';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import { appRegistry } from './registry.js';
import { fetcher } from './fetcher.js';
import { createShellSourceType } from './sources/shellSourceType.js';

// A page of the app itself (Modules, A/B tests) written like the pages of the modules: a DSL view run by the same renderer with
// the same components, so it looks and behaves like them. Its data comes from the shell, not from a route: a source written
// `$type: shell` with `name: <key>` is answered from `data` (sources/shellSourceType.ts).
export function ShellPage({ yaml, data }: { yaml: string; data: Record<string, unknown> }): React.ReactElement {
  const sourceTypes = useMemo(() => ({ shell: createShellSourceType(data) }), [data]);
  // The sources are read when the page is mounted: it is mounted again when the data changes.
  return <GenericPageRunner key={JSON.stringify(data)} yamlText={yaml} registry={appRegistry} fetcher={fetcher} sourceTypes={sourceTypes} />;
}
