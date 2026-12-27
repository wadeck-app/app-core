import React, { useState } from 'react';
import { ButtonAction } from '@wadeck-app/dsl-ui';
import { getErrorMessage } from '#src/http/errors.js';
import { CHOOSE_CANCELLED_MESSAGE, choosePin } from '../session/elevation.js';
import { ChangePinForm } from './ChangePinForm.js';
import { lengthRule } from '../session/pinStatus.js';
import { ResetHint, usePinStatus } from '../prompt/ResetHint.js';

export function PinMenuContent(): React.ReactElement {
  const { status, error } = usePinStatus(true);
  const [chooseError, setChooseError] = useState<string | undefined>(undefined);

  const choose = async (): Promise<void> => {
    setChooseError(undefined);
    try {
      await choosePin();
      // The PIN exists now: reopen to see the change form.
    } catch (err) {
      const message = getErrorMessage(err);
      // Closing the dialog is an answer, not a failure (LockControl does the same).
      if (message !== CHOOSE_CANCELLED_MESSAGE) {
        setChooseError(message);
      }
    }
  };

  return (
    <div className="w-80 max-w-full text-sm">
      {status === undefined && error === undefined ? <p className="text-muted">Reading the PIN status...</p> : null}
      {status?.pinSet === false ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-content">Choose a PIN</h3>
            <p className="text-xs leading-relaxed text-muted">{`No PIN is set yet: sensitive actions are refused until you choose one${lengthRule(status.minPinLength, status.maxPinLength) === '' ? '' : ` (${lengthRule(status.minPinLength, status.maxPinLength)})`}.`}</p>
          </div>
          {chooseError === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {chooseError}
            </p>
          )}
          <div className="flex justify-end">
            <ButtonAction label="Choose a PIN" variant="primary" onClick={() => void choose()} />
          </div>
        </div>
      ) : null}
      {status?.pinSet === true ? <ChangePinForm rule={lengthRule(status.minPinLength, status.maxPinLength)} /> : null}
      <ResetHint status={status} error={error} />
    </div>
  );
}
