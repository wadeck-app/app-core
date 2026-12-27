import React, { useEffect, useState } from 'react';
import { FieldText } from '@wadeck-app/dsl-ui';
import { validateField, type Field } from '../model/instanceSettings.js';

// A text field that stores what is typed while it is valid and says why it is not when it is not (never clamps, never stores a bad value).
// `value` is what is stored: when it changes from elsewhere (reset, the picker) the field shows it.
export function CheckedText({ field, label, value, onValid, width }: { field: Field; label: string; value: string; onValid: (v: string) => void; width?: 'sm' | 'md' }): React.ReactElement {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft((current) => (current.toLowerCase() === value.toLowerCase() ? current : value));
  }, [value]);
  return (
    <FieldText
      label={label}
      value={draft}
      width={width}
      error={validateField(field, draft)}
      spellCheck={false}
      onChange={(next) => {
        setDraft(next);
        if (validateField(field, next) === undefined) {
          onValid(next);
        }
      }}
    />
  );
}
