import React from 'react';
import { ScenarioChoices } from './ScenarioChoices.js';
import { ScenarioIcon } from './ScenarioIcon.js';
import { TopBarPopover } from '#src/layout/topbar/TopBarPopover.js';
import { useScenariosEnabled } from '../session/ScenariosEnabled.js';
import { useScenarioPanel, type ScenarioPanel } from './scenarioPanel.js';

function titleOf(panel: ScenarioPanel | undefined): string {
  if (panel === undefined) {
    return 'Scenarios: none for this page';
  }
  const chosen = panel.choices.find((choice) => choice.id === panel.chosen);
  return chosen === undefined ? `Scenarios: ${panel.choices.length} available, real data` : `Scenario: ${chosen.label} (mock data)`;
}

// The control of the scenarios, in the top bar. It is always there while the scenarios are on (development or --scenarios): a feature that
// shows only on some pages cannot be found. The badge says how many scenarios the page has, 0 included.
export function ScenarioControl(): React.ReactElement | null {
  const enabled = useScenariosEnabled();
  const panel = useScenarioPanel();
  if (!enabled) {
    return null;
  }
  return (
    <TopBarPopover icon={<ScenarioIcon panel={panel} />} label="Scenarios" title={titleOf(panel)}>
      <ScenarioChoices panel={panel} />
    </TopBarPopover>
  );
}

