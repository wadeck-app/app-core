import React from 'react';
import { KeyRound } from 'lucide-react';
import { TopBarPopover } from '#src/layout/topbar/TopBarPopover.js';
import { PinMenuContent } from './PinMenuContent.js';

// Top-bar entry for the PIN, reachable locked, unlocked, and while no PIN exists: choose the first PIN, or change it with the
// current one. The lock button (LockControl) stays the way to lock.
export function PinMenu(): React.ReactElement {
  return (
    <TopBarPopover icon={<KeyRound size={14} />} label="PIN settings">
      <PinMenuContent />
    </TopBarPopover>
  );
}
