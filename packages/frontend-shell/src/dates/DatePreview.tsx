import React, { useMemo } from 'react';
import { createDateFormatter, type DateSettings } from '@wadeck-app/dsl-ui';

// What the settings do, shown on the current moment and on one a few minutes ago, with the formatter they build.
export function Preview({ settings }: { settings: DateSettings }): React.ReactElement {
  const formatter = useMemo(() => createDateFormatter(settings), [settings]);
  const now = Date.now();
  const ago = now - 5 * 60_000;
  const rows: Array<[string, string]> = [
    ['Short', formatter.format(now, 'short')],
    ['Medium', formatter.format(now, 'medium')],
    ['Long', formatter.format(now, 'long')],
    ['Date only', formatter.format(now, 'medium', 'date')],
    ['Time only', formatter.format(now, 'medium', 'time')],
    ['Relative', formatter.relative(ago, now)],
    ['Exact (tooltip)', formatter.exact(now)],
    ['Week', formatter.weekdays().join(' ')],
  ];
  return (
    <dl aria-label="Preview" className="mt-3 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 rounded border border-border bg-bg p-3 text-xs">
      {rows.map(([name, text]) => (
        <React.Fragment key={name}>
          <dt className="text-muted">{name}</dt>
          <dd className="font-mono text-content">{text}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
