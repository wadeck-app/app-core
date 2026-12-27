import React from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import { ButtonAction, RadioGroup } from '@wadeck-app/dsl-ui';
import { REAL_SCENARIO_ID } from '@wadeck-app/app-core-sdk/scenarios';
import type { ScenarioPanel } from './scenarioPanel.js';

// The choice of scenario and its reset, one line per scenario: what a scenario does is its tooltip, not a paragraph in the list.
export function ScenarioChoices({ panel }: { panel: ScenarioPanel | undefined }): React.ReactElement {
  if (panel === undefined) {
    return <p className="w-56 text-sm text-muted">No scenario for this page.</p>;
  }
  const active = panel.chosen !== REAL_SCENARIO_ID;
  return (
    <div className="w-64 max-w-[calc(100vw-2rem)]">
      <RadioGroup
        label="Scenario"
        options={[{ value: REAL_SCENARIO_ID, label: 'Real data' }, ...panel.choices.map((choice) => ({ value: choice.id, label: choice.label }))]}
        value={panel.chosen}
        onChange={panel.choose}
      />
      <div className="mt-2 flex justify-end gap-2">
        <ButtonAction
          label="Restart scenario"
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          variant="secondary"
          size="xs"
          disabled={!active}
          disabledReason="No scenario is running."
          onClick={panel.reset}
        />
        <ButtonAction
          label="Back to real data"
          icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
          variant="secondary"
          size="xs"
          disabled={!active}
          disabledReason="The page already runs on the real data."
          onClick={() => panel.choose(REAL_SCENARIO_ID)}
        />
      </div>
    </div>
  );
}
