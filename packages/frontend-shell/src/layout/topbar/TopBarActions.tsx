import React from 'react';
import { Ellipsis } from 'lucide-react';
import { ModuleWidget, widgetsFor } from '#src/modules/ModuleWidgets.js';
import type { FailedModuleSummary, LoadedModuleSummary } from '#src/modules/types.js';
import { VersionsMenu } from '#src/update/VersionsMenu.js';
import { DateSettingsButton } from '#src/dates/DateSettingsDialog.js';
import { LockControl } from '#src/auth/controls/LockControl.js';
import { UpdateControl } from '#src/update/UpdateControl.js';
import { ScenarioControl } from '#src/scenarios/controls/ScenarioControls.js';
import { ThemeControls } from '#src/theme/ThemeControls.js';
import { InstanceControl } from '#src/instance/editor/InstanceControl.js';
import { TopBarPopover } from './TopBarPopover.js';
import { useNarrowBar } from './useNarrowBar.js';

// Right-aligned group shared by every top bar: navbar widgets, date settings, versions menu, theme toggle. On a narrow window (a phone) they
// do not fit next to the tabs: the same controls sit in one "More actions" popover, none is dropped.
export function TopBarActions({ modules, failed = [] }: { modules: LoadedModuleSummary[]; failed?: FailedModuleSummary[] }): React.ReactElement {
  const narrow = useNarrowBar();
  const controls = (
    <>
      {widgetsFor(modules, 'navbar').map((w) => (
        <span key={w.key} className="flex items-center" data-module-widget="navbar" data-module-id={w.moduleId}>
          <ModuleWidget moduleId={w.moduleId} rawYaml={w.rawYaml} build={w.build} slot="navbar" />
        </span>
      ))}
      <UpdateControl />
      <LockControl />
      <ScenarioControl />
      <DateSettingsButton />
      <VersionsMenu modules={modules} failed={failed} />
      <ThemeControls />
      <InstanceControl />
    </>
  );
  if (narrow) {
    return (
      <span className="ml-auto flex items-center">
        <TopBarPopover icon={<Ellipsis size={14} />} label="More actions">
          <div className="flex max-w-[16rem] flex-wrap items-center gap-3">{controls}</div>
        </TopBarPopover>
      </span>
    );
  }
  return <span className="ml-auto flex items-center gap-3">{controls}</span>;
}
