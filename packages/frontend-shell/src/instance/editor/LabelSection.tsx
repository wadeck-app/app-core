import React from 'react';
import { RadioGroup, Switch } from '@wadeck-app/dsl-ui';
import { ColourSection } from './ColourSection.js';
import { LIMITS, SIZES, patchOverrides, type Size } from '../model/instanceSettings.js';
import { CheckedText } from './CheckedText.js';
import { useEffectiveInstance } from '../model/useInstance.js';

export function LabelSection({ colour = true }: { colour?: boolean }): React.ReactElement {
  const eff = useEffectiveInstance();
  return (
    <div className="space-y-2">
      <CheckedText field="label" label={`Label, top left (max ${LIMITS.label})`} value={eff.label} onValid={(v) => patchOverrides({ label: v })} />
      {colour ? <ColourSection /> : null}
      <RadioGroup label="Size" orientation="horizontal" value={eff.size} onChange={(s) => patchOverrides({ size: s as Size })} options={SIZES.map((s) => ({ value: s, label: s }))} />
      <Switch label="Bold" checked={eff.bold} onChange={(b) => patchOverrides({ bold: b })} />
    </div>
  );
}
