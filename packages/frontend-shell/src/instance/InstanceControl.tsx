import React, { useState } from 'react';
import { Tag } from 'lucide-react';
import { Drawer, IconButton, Tabs } from '@wadeck-app/dsl-ui';
import { TopBarPopover } from '../layout/TopBarPopover.js';
import { ColourSection, InstanceForm, InstancePreview, LabelSection, ResetRow, TitleSection } from './InstanceForm.js';
import { useInstanceConfigVariant, type ConfigVariant } from './InstanceConfigVariant.js';

const NAME = 'Instance label and title';

// The preview stays pinned at the top while the rest scrolls under it.
function Sticky({ fluid = false }: { fluid?: boolean }): React.ReactElement {
  return (
    <div className={`${fluid ? 'w-full' : 'w-80 max-w-[calc(100vw-2rem)]'} max-h-[min(36rem,calc(100vh-6rem))] overflow-y-auto text-sm`} data-instance-form>
      <div className="sticky top-0 z-10 bg-surface p-2 pb-1">
        <InstancePreview />
      </div>
      <div className="space-y-3 p-2 pt-1">
        <TitleSection />
        <LabelSection />
        <ResetRow />
      </div>
    </div>
  );
}

function TabbedForm(): React.ReactElement {
  const [tab, setTab] = useState('title');
  return (
    <div className="max-h-[min(36rem,calc(100vh-6rem))] w-80 max-w-[calc(100vw-2rem)] space-y-2 overflow-y-auto p-1 text-sm" data-instance-form>
      <InstancePreview />
      <Tabs
        ariaLabel="Instance settings"
        size="sm"
        padding="sm"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'title', label: 'Title', children: <TitleSection /> },
          { key: 'label', label: 'Label', children: <LabelSection /> },
        ]}
      />
      <ResetRow />
    </div>
  );
}

function Columns(): React.ReactElement {
  return (
    <div className="w-[42rem] max-w-[calc(100vw-2rem)] space-y-3 text-sm" data-instance-form>
      <div className="flex flex-wrap gap-4">
        <div className="min-w-56 flex-1 space-y-3">
          <TitleSection />
          <LabelSection colour={false} />
        </div>
        <div className="min-w-64 flex-1 space-y-3">
          <InstancePreview />
          <ColourSection />
        </div>
      </div>
      <ResetRow />
    </div>
  );
}

function body(variant: Exclude<ConfigVariant, 'drawer'>): React.ReactElement {
  switch (variant) {
    case 'stack':
      return <InstanceForm />;
    case 'tabs':
      return <TabbedForm />;
    case 'sticky':
      return <Sticky />;
    case 'columns':
      return <Columns />;
  }
}

// The top bar entry of the configuration of the label and the title, in the layout the A/B test "Instance control" chose.
export function InstanceControl(): React.ReactElement {
  const variant = useInstanceConfigVariant();
  const [open, setOpen] = useState(false);
  const icon = <Tag size={14} />;
  if (variant === 'drawer') {
    return (
      <>
        <IconButton icon={icon} aria-label={NAME} title={NAME} variant="ghost" size="icon-sm" onClick={() => setOpen(true)} />
        <Drawer open={open} onClose={() => setOpen(false)} side="right" size="sm" title={NAME}>
          <Sticky fluid />
        </Drawer>
      </>
    );
  }
  return (
    <TopBarPopover icon={icon} label={NAME}>
      {body(variant)}
    </TopBarPopover>
  );
}
