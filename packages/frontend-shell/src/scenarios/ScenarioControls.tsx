import React from 'react';
import { FlaskConical, RotateCcw, Undo2 } from 'lucide-react';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { REAL_SCENARIO_ID } from '@wadeck-app/app-core-sdk/scenarios';
import { TopBarPopover } from '../layout/TopBarPopover.js';
import { useScenariosEnabled } from './ScenariosEnabled.js';
import { useScenarioPanel, type ScenarioPanel } from './scenarioPanel.js';

// The choice of scenario and its reset, one line per scenario: what a scenario does is its tooltip, not a paragraph in the list.
function ScenarioChoices({ panel }: { panel: ScenarioPanel | undefined }): React.ReactElement {
  if (panel === undefined) {
    return <p className="w-56 text-sm text-muted">No scenario for this page.</p>;
  }
  const active = panel.chosen !== REAL_SCENARIO_ID;
  return (
    <div className="w-64 max-w-[calc(100vw-2rem)]">
      <div role="radiogroup" aria-label="Scenario" className="max-h-[60vh] space-y-0.5 overflow-y-auto">
        {[{ id: REAL_SCENARIO_ID, label: 'Real data', hint: 'The page talks to the real backend, as in production.' }, ...panel.choices].map((choice) => (
          <label key={choice.id} title={`${choice.hint} (?scenario=${choice.id})`} data-scenario-id={choice.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm text-content hover:bg-bg-secondary">
            <input type="radio" name={`scenario-${panel.moduleId}`} checked={panel.chosen === choice.id} onChange={() => panel.choose(choice.id)} />
            <span className="truncate">{choice.label}</span>
          </label>
        ))}
      </div>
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

// The flask, with the number of scenarios of the page as a small badge (the flask takes the warning tone while one of them runs, the badge stays neutral).
function ScenarioIcon({ panel }: { panel: ScenarioPanel | undefined }): React.ReactElement {
  const count = panel?.choices.length ?? 0;
  const active = panel !== undefined && panel.chosen !== REAL_SCENARIO_ID;
  return (
    <span className="relative inline-flex">
      <FlaskConical size={14} aria-hidden="true" className={active ? 'text-warning' : undefined} />
      <span
        data-testid="scenario-count"
        className="absolute -right-2 -top-2 min-w-[0.9rem] rounded-full bg-bg-secondary px-1 text-center text-[9px] font-semibold leading-[0.9rem] text-muted"
      >
        {count}
      </span>
    </span>
  );
}
