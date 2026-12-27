import React from 'react';
import { Eye, RefreshCw, Undo2 } from 'lucide-react';
import { ButtonAction, ChipButton, CompactSelect, RelativeDate } from '@wadeck-app/dsl-ui';
import type { RefreshInterval } from './useDashboardState.js';

export interface ModuleFilterOption {
  id: string;
  title: string;
  count: number;
}

export interface DashboardBarProps {
  // When the dashboard last ran, shown so a stale screen is never mistaken for a live one.
  refreshedAt: number;
  onRefresh: () => void;
  hiddenCount: number;
  onRestore: () => void;
  // Whether the user changed the layout of the widgets, and the way back to the default one.
  layoutCustomized: boolean;
  onResetLayout: () => void;
  modules: ModuleFilterOption[];
  // The module the dashboard is narrowed to; undefined shows every module.
  filter: string | undefined;
  onFilter: (id: string | undefined) => void;
  interval: RefreshInterval;
  onInterval: (interval: RefreshInterval) => void;
}

const INTERVAL_OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: '30s', label: '30 s' },
  { value: '1m', label: '1 min' },
  { value: '5m', label: '5 min' },
];

// The strip above the widgets, which stays at the top of the page while the widgets scroll under it: the module filter
// (one connected control, each module with the number of its widgets), when the data is from, an automatic refresh and a
// refresh button, and the ways back from what the user changed (hidden widgets, a custom layout).
export function DashboardBar(props: DashboardBarProps): React.ReactElement {
  const { refreshedAt, onRefresh, hiddenCount, onRestore, layoutCustomized, onResetLayout, modules, filter, onFilter, interval, onInterval } = props;
  // Sticks below the top bar of the AppShell, whose height follows its `barOnScroll` state (0 outside the shell).
  return (
    <div role="toolbar" aria-label="Dashboard controls" className="sticky top-[var(--app-shell-bar-height,0px)] z-10 -mx-2 mb-4 flex flex-wrap items-center gap-2 bg-bg px-2 py-2">
      {modules.length > 1 ? (
        <div role="group" aria-label="Show widgets of" className="flex flex-wrap items-center gap-1.5">
          <ChipButton active={filter === undefined} onClick={() => onFilter(undefined)}>
            All
          </ChipButton>
          {modules.map((m) => (
            <ChipButton key={m.id} active={filter === m.id} onClick={() => onFilter(filter === m.id ? undefined : m.id)}>
              {`${m.title} (${m.count})`}
            </ChipButton>
          ))}
        </div>
      ) : null}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {layoutCustomized ? <ButtonAction label="Reset layout" variant="secondary" size="xs" icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />} onClick={onResetLayout} /> : null}
        {hiddenCount > 0 ? <ButtonAction label={`Show ${hiddenCount} hidden`} variant="secondary" size="xs" icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />} onClick={onRestore} /> : null}
        <span className="text-xs text-muted">
          Updated <RelativeDate date={refreshedAt} live tooltip />
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          Auto-refresh
          <CompactSelect size="sm" ariaLabel="Auto-refresh" value={interval} options={INTERVAL_OPTIONS} onChange={(value) => onInterval(value as RefreshInterval)} />
        </span>
        <ButtonAction label="Refresh" variant="secondary" size="xs" icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />} onClick={onRefresh} />
      </div>
    </div>
  );
}
