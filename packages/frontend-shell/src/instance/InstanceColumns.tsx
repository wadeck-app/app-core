import React from 'react';
import { ColourSection } from './ColourSection.js';
import { InstancePreview } from './InstancePreview.js';
import { LabelSection } from './LabelSection.js';
import { ResetRow } from './ResetRow.js';
import { TitleSection } from './TitleSection.js';

// A/B "Instance control", decided: a wide popover in two columns, the fields on the left, the preview and the colour picker on the right.
export function InstanceColumns(): React.ReactElement {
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
