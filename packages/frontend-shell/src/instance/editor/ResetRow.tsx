import React from 'react';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { resetOverrides, useOverrides } from '../model/instanceSettings.js';
import { useInstanceState } from '../model/useInstance.js';

export function ResetRow(): React.ReactElement {
  const overrides = useOverrides();
  const server = useInstanceState();
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted">{server.state === 'error' ? 'instance.json is refused: see the error on the page.' : 'Kept in this browser.'}</span>
      <ButtonAction label="Reset to the defaults" variant="secondary" size="xs" disabled={Object.keys(overrides).length === 0} disabledReason="Nothing was changed in this browser." onClick={resetOverrides} />
    </div>
  );
}
