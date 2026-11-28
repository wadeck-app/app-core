import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { FlaskConical, Undo2 } from 'lucide-react';
import { useAbTest } from '@wadeck-app/dsl-ui';
import { REAL_SCENARIO_ID } from '@wadeck-app/app-core-sdk/scenarios';
import { TopBarPopover } from '../layout/TopBarPopover.js';
import { useDockTests } from '../useDockTests.js';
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

function titleOf(panel: ScenarioPanel | undefined): string {
  if (panel === undefined) {
    return 'Scenarios: none for this page';
  }
  const chosen = panel.choices.find((choice) => choice.id === panel.chosen);
  return chosen === undefined ? `Scenarios: ${panel.choices.length} available, real data` : `Scenario: ${chosen.label} (mock data)`;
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

// The one control of the scenarios, mounted in the top bar. It is always there while the scenarios are on (development or --scenarios): a feature
// that shows only on some pages cannot be found. A discreet number says how many scenarios the page has (none: no number). Its button is in the
// top bar ("topbar") or a round button at the bottom right of the window, drawn through a portal ("floating").
export function ScenarioControl(): React.ReactElement | null {
  const enabled = useScenariosEnabled();
  return enabled ? <PlacedControl /> : null;
}

function PlacedControl(): React.ReactElement {
  const placement = usePlacement();
  const panel = useScenarioPanel();
  const [open, setOpen] = useState(false);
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

// The flask, with the number of scenarios of the page as a small badge (warning tone while one of them runs).
function ScenarioIcon({ panel }: { panel: ScenarioPanel | undefined }): React.ReactElement {
  const count = panel?.choices.length ?? 0;
  const active = panel !== undefined && panel.chosen !== REAL_SCENARIO_ID;
  return (
    <span className="relative inline-flex">
      <FlaskConical size={14} aria-hidden="true" />
      {count > 0 ? (
        <span
          data-testid="scenario-count"
          className={`absolute -right-2 -top-2 min-w-[0.9rem] rounded-full px-1 text-center text-[9px] font-semibold leading-[0.9rem] ${active ? 'bg-warning text-white' : 'bg-bg-secondary text-muted'}`}
        >
          {count}
        </span>
      ) : null}
    </span>
  );
}
