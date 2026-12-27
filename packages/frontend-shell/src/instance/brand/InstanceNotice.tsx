import React from 'react';
import { useInstanceState } from '../model/useInstance.js';

// The visible error of a refused instance.json: not a blank page, not the default look in silence.
export function InstanceNotice(): React.ReactElement | null {
  const state = useInstanceState();
  if (state.state !== 'error') {
    return null;
  }
  return (
    <p role="alert" data-instance-error className="px-4 py-3 text-danger">
      The instance file is refused, the default look is used until it is fixed: {state.message}
    </p>
  );
}
