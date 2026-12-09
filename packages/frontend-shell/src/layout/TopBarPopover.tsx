import React, { useState } from 'react';
import { IconButton, Popover } from '@wadeck-app/dsl-ui';

export interface TopBarPopoverProps {
  icon: React.ReactNode;
  // The accessible name of the button; also its tooltip unless `title` says more.
  label: string;
  // The tooltip (the state of the thing, not just its name).
  title?: string;
  children: React.ReactNode;
}

// The icon button of the top bar that opens a popover. Its tooltip is dsl-ui's (a card, never the native title): the card closes on a click,
// so it is already gone when the popover it announces opens and nothing here has to switch it off.
export function TopBarPopover({ icon, label, title = label, children }: TopBarPopoverProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Popover side="bottom" align="end" open={open} onOpenChange={setOpen} ariaLabel={label} trigger={<IconButton icon={icon} aria-label={label} title={title} variant="ghost" size="icon-sm" />}>
      {children}
    </Popover>
  );
}
