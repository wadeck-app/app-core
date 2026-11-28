import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { FlaskConical, Undo2 } from 'lucide-react';
import { useAbTest } from '@wadeck-app/dsl-ui';
import { REAL_SCENARIO_ID } from '@wadeck-app/app-core-sdk/scenarios';
import { TopBarPopover } from '../layout/TopBarPopover.js';
import { useDockTests } from '../useDockTests.js';
import { useScenarioPanel, type ScenarioPanel } from './scenarioPanel.js';

// The choice of scenario and its reset, as a list. Shared by every placement.
function ScenarioChoices({ panel }: { panel: ScenarioPanel }): React.ReactElement {
  const active = panel.chosen !== REAL_SCENARIO_ID;
  return (
    <div className="w-80 max-w-[calc(100vw-2rem)]">
      <h3 className="mb-1 text-sm font-semibold text-content">Scenarios of {panel.pagePath}</h3>
      <p className="mb-2 text-xs text-muted">A scenario runs this page on mock data, in this browser. Nothing reaches the real backend while one is chosen.</p>
      <div role="radiogroup" aria-label="Scenario" className="space-y-1">
        {[{ id: REAL_SCENARIO_ID, label: 'Real data', hint: 'The page talks to the real backend, as in production.' }, ...panel.choices].map((choice) => (
          <label key={choice.id} title={choice.hint} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-sm text-content hover:bg-bg-secondary">
            <input type="radio" name={`scenario-${panel.moduleId}`} className="mt-1" checked={panel.chosen === choice.id} onChange={() => panel.choose(choice.id)} />
            <span>
              {choice.label}
              <span className="block text-xs text-muted">{choice.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={!active}
          onClick={panel.reset}
          className="inline-flex items-center gap-1.5 rounded border border-border bg-surface px-2 py-1 text-xs text-content hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          Reset the data
        </button>
      </div>
    </div>
  );
}

function titleOf(panel: ScenarioPanel): string {
  const chosen = panel.choices.find((choice) => choice.id === panel.chosen);
  return chosen === undefined ? 'Scenarios: real data' : `Scenario: ${chosen.label} (mock data)`;
}

type Placement = 'topbar' | 'floating';

// Where the control sits is under comparison (A/B "Scenario control", in the dock): the choice is applied here, on the real pages.
function usePlacement(): Placement {
  const test = useAbTest<Placement>({
    id: 'scenario-control',
    label: 'Scenario control',
    initial: 'topbar',
    options: {
      topbar: { label: 'Top bar', hint: 'An icon next to the date settings opens the list of scenarios of the page.' },
      floating: { label: 'Floating', hint: 'A round button at the bottom right of the window opens the list of scenarios of the page.' },
    },
  });
  useDockTests([test]);
  return test.value;
}

// The one control of the scenarios, mounted in the top bar: it shows only when the page on screen has scenarios. Its button is in the top bar
// ("topbar") or a round button at the bottom right of the window, drawn through a portal ("floating").
export function ScenarioControl(): React.ReactElement | null {
  const placement = usePlacement();
  const panel = useScenarioPanel();
  const [open, setOpen] = useState(false);
  if (panel === undefined) {
    return null;
  }
  if (placement === 'topbar') {
    return (
      <TopBarPopover icon={<ScenarioIcon panel={panel} />} label="Scenarios" title={titleOf(panel)}>
        <ScenarioChoices panel={panel} />
      </TopBarPopover>
    );
  }
  return createPortal(
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open ? (
        <div role="dialog" aria-label="Scenarios" className="rounded border border-border bg-surface p-3 shadow-lg">
          <ScenarioChoices panel={panel} />
        </div>
      ) : null}
      <button
        type="button"
        aria-label="Scenarios"
        aria-expanded={open}
        title={titleOf(panel)}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full border border-border bg-surface p-3 text-content shadow-lg hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ScenarioIcon panel={panel} />
      </button>
    </div>,
    document.body,
  );
}

// The flask, with a dot in the warning tone while a scenario runs.
function ScenarioIcon({ panel }: { panel: ScenarioPanel }): React.ReactElement {
  const active = panel.chosen !== REAL_SCENARIO_ID;
  return (
    <span className="relative inline-flex">
      <FlaskConical size={14} aria-hidden="true" />
      {active ? <span data-testid="scenario-active-dot" className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-warning" /> : null}
    </span>
  );
}
