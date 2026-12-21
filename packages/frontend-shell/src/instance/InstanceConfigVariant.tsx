import React, { createContext, useContext } from 'react';
import { useAbTest } from '@wadeck-app/dsl-ui';
import { useDockTests } from '../useDockTests.js';

export type ConfigVariant = 'stack' | 'tabs' | 'sticky' | 'columns' | 'drawer';

const VariantContext = createContext<ConfigVariant>('sticky');
export const useInstanceConfigVariant = (): ConfigVariant => useContext(VariantContext);

// A/B "Instance control": the layout of the configuration of the label and the title. Every variant has the live preview and the colour picker.
// Declared once, here, inside the dock's host; the top bar reads it.
export function InstanceConfigProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const test = useAbTest<ConfigVariant>({
    id: 'instance-config',
    label: 'Instance control',
    initial: 'sticky',
    options: {
      stack: { label: 'Stack', hint: 'One popover: the preview, then the title and the label fields stacked.' },
      tabs: { label: 'Tabs', hint: 'One popover: a shared preview, then tabs Title and Label so only one group of fields shows.' },
      sticky: { label: 'Sticky', hint: 'One popover: the preview stays pinned at the top while the form (picker included) scrolls under it.' },
      columns: { label: 'Columns', hint: 'A wide popover in two columns: the fields on the left, the preview and the colour picker on the right.' },
      drawer: { label: 'Drawer', hint: 'A right-hand drawer with the preview pinned on top and the full form, picker included.' },
    },
  });
  useDockTests([test]);
  return <VariantContext.Provider value={test.value}>{children}</VariantContext.Provider>;
}
