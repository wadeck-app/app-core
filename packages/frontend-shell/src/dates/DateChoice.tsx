import React from 'react';
import type { DateSettings } from '@wadeck-app/dsl-ui';
import { useDateSettingsControl } from './DateFormatContext.js';

const SELECT = 'rounded border border-border bg-surface px-1.5 py-1 text-xs text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50';
const LABEL = 'flex items-center justify-between gap-3 text-sm text-content';

export function Choice<K extends keyof DateSettings>({ label, field, options, disabled = false }: { label: string; field: K; options: Array<[DateSettings[K], string]>; disabled?: boolean }): React.ReactElement {
  const { settings, update } = useDateSettingsControl();
  return (
    <label className={LABEL}>
      {label}
      <select className={SELECT} value={settings[field]} disabled={disabled} onChange={(e) => update({ [field]: e.target.value } as Partial<DateSettings>)}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
