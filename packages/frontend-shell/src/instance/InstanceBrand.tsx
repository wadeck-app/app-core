import React from 'react';
import { useAbTest } from '@wadeck-app/dsl-ui';
import { useDockTests } from '../useDockTests.js';
import { readableTextOn } from './instanceColor.js';
import { instanceOf, useInstanceState } from './useInstance.js';

type BrandVariant = 'text' | 'pill' | 'bar' | 'tint' | 'dot';

// A/B "Instance label": how the label and color of instance.json are drawn in the top left of the shell.
function useBrandVariant(): BrandVariant {
  const test = useAbTest<BrandVariant>({
    id: 'instance-label',
    label: 'Instance label',
    initial: 'text',
    options: {
      text: { label: 'Text', hint: 'The label in the instance color (pulled toward the text color of the theme to stay readable).' },
      pill: { label: 'Pill', hint: 'The label on a filled pill of the instance color; the text color is computed (4.5:1).' },
      bar: { label: 'Bar', hint: 'The label in the theme text color with a 3px bar of the instance color under it.' },
      tint: { label: 'Tint', hint: 'The label on a tinted block of the top bar, full height.' },
      dot: { label: 'Dot', hint: 'A dot of the instance color before the label.' },
    },
  });
  useDockTests([test]);
  return test.value;
}

// The brand of the top bar: today's bold "app-core" unless instance.json says otherwise. Without a color every variant is the plain label.
export function InstanceBrand(): React.ReactElement {
  const variant = useBrandVariant();
  const { label, color } = instanceOf(useInstanceState());
  if (color === undefined) {
    return <>{label}</>;
  }
  switch (variant) {
    case 'text':
      return (
        <span data-instance-brand="text" style={{ color: `color-mix(in srgb, ${color} 70%, var(--color-content))` }}>
          {label}
        </span>
      );
    case 'pill':
      return (
        <span data-instance-brand="pill" className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: color, color: readableTextOn(color) }}>
          {label}
        </span>
      );
    case 'bar':
      return (
        <span data-instance-brand="bar" className="border-b-[3px] pb-0.5" style={{ borderColor: color }}>
          {label}
        </span>
      );
    case 'tint':
      return (
        <span
          data-instance-brand="tint"
          className="-mx-2 flex h-[var(--app-shell-bar-height)] items-center px-3"
          style={{ backgroundColor: `color-mix(in srgb, ${color} 25%, var(--color-surface))`, boxShadow: `inset 0 -3px 0 ${color}` }}
        >
          {label}
        </span>
      );
    case 'dot':
      return (
        <span data-instance-brand="dot" className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
          {label}
        </span>
      );
  }
}
