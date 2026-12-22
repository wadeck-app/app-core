import React from 'react';
import type { ComponentRegistryEntry } from '@wadeck-app/dsl-renderer';
import { ModuleView } from './ModuleView.js';

// `GET /api/slots/:id` serves a contribution that declares its own `$sources`, `$actions`, `$queries` or `$vars` wrapped as
// `{ $type: 'NestedPage', moduleId, document }` (server/src/routes/slots.ts). It runs as a page of its own (decision D-nested-runner of dsl-owner): its entries
// are its own, scoped from the host page's, the requests go through the fetcher in effect, and it reads the route of the host page.
// The document is JSON, which is YAML, so the runner takes it as it is. `moduleId` is for the page of the contribution to be said in an error (not drawn yet).
export const NestedPageEntry: ComponentRegistryEntry = {
  name: 'NestedPage',
  category: 'composite',
  tags: ['slot', 'internal'],
  knownKeys: ['moduleId', 'document'],
  render: ({ node }) => <ModuleView rawYaml={JSON.stringify(node['document'])} />,
};
