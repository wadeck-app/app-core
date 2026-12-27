import React from 'react';
import { FlaskConical } from 'lucide-react';
import { REAL_SCENARIO_ID } from '@wadeck-app/app-core-sdk/scenarios';
import type { ScenarioPanel } from './scenarioPanel.js';

// The flask, with the number of scenarios of the page as a small badge (the flask takes the warning tone while one of them runs, the badge stays neutral).
export function ScenarioIcon({ panel }: { panel: ScenarioPanel | undefined }): React.ReactElement {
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
