import { useSyncExternalStore } from 'react';

// What the scenario controls (top bar icon, floating button, page banner) show and do for the page on screen. The ScenarioSession of the page
// publishes it while it is mounted; the controls only read it, so where they sit is a layout choice that never touches the session.
export interface ScenarioPanel {
  readonly moduleId: string;
  readonly pagePath: string;
  readonly choices: ReadonlyArray<{ id: string; label: string; hint: string }>;
  // The id of the chosen scenario, or REAL_SCENARIO_ID.
  readonly chosen: string;
  readonly choose: (id: string) => void;
  // Starts the chosen scenario again from its initial data.
  readonly reset: () => void;
}

let current: ScenarioPanel | undefined;
const listeners = new Set<() => void>();

export function publishScenarioPanel(panel: ScenarioPanel | undefined): void {
  current = panel;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useScenarioPanel(): ScenarioPanel | undefined {
  return useSyncExternalStore(subscribe, () => current);
}
