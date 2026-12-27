import React from 'react';
import { BrandText } from '../brand/BrandText.js';
import { currentBaseTitle } from '../brand/InstanceTitle.js';
import { composeTitle } from '../model/titleCompose.js';
import { useEffectiveInstance } from '../model/useInstance.js';

// What the tab and the top bar will show, as typed.
export function InstancePreview(): React.ReactElement {
  const eff = useEffectiveInstance();
  return (
    <div data-instance-preview className="space-y-1 rounded-md border border-border bg-surface p-2 text-sm">
      <p className="truncate text-muted">
        Tab: <span className="text-content">{composeTitle(eff.titlePrefix, currentBaseTitle())}</span>
      </p>
      <p className="flex items-center gap-2 text-muted">
        Label: <BrandText eff={eff} />
      </p>
    </div>
  );
}
