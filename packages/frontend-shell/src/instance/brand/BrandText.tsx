import React from 'react';
import { SIZE_EM, type Effective } from '../model/instanceSettings.js';

// The label of the top bar. A fixed color and the primary color are both pulled toward the text color of the theme, so they stay readable in
// light and dark (the primary one is a theme token: no fixed color). Without a color the theme's own text color applies.
export function colorStyle(color: string | undefined): string | undefined {
  if (color === undefined) {
    return undefined;
  }
  return color === 'primary' ? 'color-mix(in srgb, var(--color-primary) 80%, var(--color-content))' : `color-mix(in srgb, ${color} 70%, var(--color-content))`;
}

export function BrandText({ eff }: { eff: Pick<Effective, 'label' | 'color' | 'size' | 'bold'> }): React.ReactElement {
  return (
    <span data-instance-brand style={{ color: colorStyle(eff.color), fontSize: SIZE_EM[eff.size], fontWeight: eff.bold ? undefined : 400 }}>
      {eff.label}
    </span>
  );
}
