import React from 'react';
import { Tag } from 'lucide-react';
import { TopBarPopover } from '#src/layout/topbar/TopBarPopover.js';
import { InstanceColumns } from './InstanceColumns.js';

const NAME = 'Instance label and title';

// The top bar entry of the configuration of the label and the title.
export function InstanceControl(): React.ReactElement {
  return (
    <TopBarPopover icon={<Tag size={14} />} label={NAME}>
      <InstanceColumns />
    </TopBarPopover>
  );
}
