import { createContext, useContext } from 'react';

// True when the shell loads the scenarios the modules ship: in development (Vite dev server), or when app-core was started with `--scenarios`
// (see App.tsx). False everywhere else, and then no scenario file is ever requested.
export const ScenariosEnabledContext = createContext<boolean>(false);

export function useScenariosEnabled(): boolean {
  return useContext(ScenariosEnabledContext);
}
