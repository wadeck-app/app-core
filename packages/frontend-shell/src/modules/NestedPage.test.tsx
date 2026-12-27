import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import type { Fetcher } from '@wadeck-app/app-core-sdk/host-types';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { FetcherContext } from '../http/fetcherContext.js';
import { createHttpSourceType } from '../sources/httpSourceType.js';
import { appRegistry } from '../host/registry.js';
import './NestedPage.js';

// A view contributed to a slot that declares its own `$sources` is served by GET /api/slots/:id wrapped in a NestedPage node (server/src/routes/slots.ts).
// The host page and the contribution both declare a source named `job`: each keeps its own data.
const HOST = ['$sources:', '  job:', '    $type: http', '    url: "GET /host/job"', '  panels:', '    $type: http', '    url: "GET /api/slots/project:project-panels"', '', '$type: VerticalStack', 'items:', '  - $type: Badge', '    label: $sources.job.name', '  - $type: ExtensionSlot', '    items: $sources.panels', ''].join('\n');

function renderHost(panels: unknown[], answers: Record<string, unknown>) {
  const fetcher: Fetcher = vi.fn(async (url: string) => {
    if (url === 'GET /host/job') {
      return { name: 'host-job' };
    }
    if (url === 'GET /api/slots/project:project-panels') {
      return panels;
    }
    if (url in answers) {
      return answers[url];
    }
    throw new Error(`unexpected request ${url}`);
  });
  render(
    <MemoryRouter initialEntries={['/modules/project/p/42']}>
      <FetcherContext.Provider value={fetcher}>
        <Routes>
          <Route path="/modules/project/p/:project" element={<GenericPageRunner yamlText={HOST} registry={appRegistry} sourceTypes={{ http: createHttpSourceType(fetcher) }} />} />
        </Routes>
      </FetcherContext.Provider>
    </MemoryRouter>,
  );
  return fetcher;
}

const nested = (document: Record<string, unknown>): unknown => ({ $type: 'NestedPage', moduleId: 'task', document });

describe('NestedPage: a contribution that runs its own sources', () => {
  it('loads its own $sources through the host fetcher, and the name it shares with the host page does not collide', async () => {
    renderHost([nested({ $sources: { job: { $type: 'http', url: 'GET /api/modules/task/job' } }, $type: 'Badge', label: '$sources.job.title' })], { 'GET /api/modules/task/job': { title: 'nested-job' } });
    expect(await screen.findByText('nested-job')).toBeInTheDocument();
    expect(screen.getByText('host-job')).toBeInTheDocument();
  });

  it('reads the route of the host page ($route.project)', async () => {
    renderHost([nested({ $sources: { job: { $type: 'http', url: 'GET /api/modules/task/job' } }, $type: 'Badge', label: '$route.project' })], { 'GET /api/modules/task/job': {} });
    await waitFor(() => expect(screen.getAllByText('42').length).toBeGreaterThan(0));
  });

  it('shows an unknown component of the nested document like any page does', async () => {
    renderHost([nested({ $type: 'NoSuchComponent', $sources: {} })], {});
    expect(await screen.findByText(/NoSuchComponent/)).toBeInTheDocument();
  });
});
