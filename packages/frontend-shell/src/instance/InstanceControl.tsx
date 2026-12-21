import React from 'react';
import { Tag } from 'lucide-react';
import { TopBarPopover } from '../layout/TopBarPopover.js';
import { ColourSection, InstancePreview, LabelSection, ResetRow, TitleSection } from './InstanceForm.js';

const NAME = 'Instance label and title';

// A/B "Instance control", decided: a wide popover in two columns, the fields on the left, the preview and the colour picker on the right.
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

// The top bar entry of the configuration of the label and the title.
export function InstanceControl(): React.ReactElement {
  return (
    <TopBarPopover icon={<Tag size={14} />} label={NAME}>
      <Columns />
    </TopBarPopover>
  );
}
