import { createContext, useContext } from 'react';
import type { Fetcher } from '@wadeck-app/app-core-sdk/host-types';
import { fetcher } from './fetcher.js';

// The fetcher the views of a page are run with: the real one, unless a scenario replaced it for the page (see scenarios/session/ScenarioHost.tsx).
export const FetcherContext = createContext<Fetcher>(fetcher);

export function useFetcher(): Fetcher {
  return useContext(FetcherContext);
}
