import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ActionTypes } from '@wadeck-app/dsl-renderer';
import { useFetcher } from '../http/fetcherContext.js';
import { createActionTypes } from './httpActionTypes.js';

/** The action types of the shell for the page in effect: `http`, `get` over the fetcher in effect (a scenario's included), `navigate` over the router. */
export function useActionTypes(): ActionTypes {
  const fetcher = useFetcher();
  const navigate = useNavigate();
  return useMemo(() => createActionTypes(fetcher, { navigate: (path, options) => void navigate(path, options) }), [fetcher, navigate]);
}
