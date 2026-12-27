import React from 'react';
import { ColorPicker, RadioGroup } from '@wadeck-app/dsl-ui';
import { CheckedText } from './CheckedText.js';
import { ColorArea } from './ColorArea.js';
import { readableTextOn } from '../model/instanceColor.js';
import { isHex, patchOverrides } from '../model/instanceSettings.js';
import { useEffectiveInstance } from '../model/useInstance.js';

// Presets: Tailwind 600 shades, readable as text once mixed with the theme text color.
const PRESETS = [
  { value: '#dc2626', label: 'Red' },
  { value: '#d97706', label: 'Amber' },
  { value: '#16a34a', label: 'Green' },
  { value: '#0d9488', label: 'Teal' },
  { value: '#2563eb', label: 'Blue' },
  { value: '#7c3aed', label: 'Violet' },
  { value: '#c026d3', label: 'Magenta' },
  { value: '#be185d', label: 'Rose' },
];
const FALLBACK_COLOR = '#d97706';

type Mode = 'none' | 'primary' | 'fixed';

// The colour: the theme text, the primary color of the theme, or a fixed one chosen on the picker, from presets or typed.
export function ColourSection(): React.ReactElement {
  const eff = useEffectiveInstance();
  const mode: Mode = eff.color === undefined ? 'none' : eff.color === 'primary' ? 'primary' : 'fixed';
  const hex = eff.color !== undefined && isHex(eff.color) ? eff.color : FALLBACK_COLOR;
  const picker = (
    <div data-colour-editor className="space-y-2">
      <ColorArea value={hex} onChange={(v) => patchOverrides({ color: v })} />
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <CheckedText field="color" label="Hex (#rgb or #rrggbb)" value={hex} onValid={(v) => patchOverrides({ color: v })} width="sm" />
        </div>
        <span aria-hidden="true" className="mt-7 rounded px-2 py-1 text-xs font-semibold" style={{ backgroundColor: hex, color: readableTextOn(hex) }}>
          Aa
        </span>
      </div>
      <ColorPicker label="Presets" radio options={PRESETS.map((p) => ({ ...p, color: p.value }))} value={hex.toLowerCase()} onChange={(v) => patchOverrides({ color: v })} />
    </div>
  );
  const modes = (
    <RadioGroup
      label="Colour"
      orientation="horizontal"
      value={mode}
      onChange={(m) => patchOverrides({ color: m === 'fixed' ? hex : m })}
      options={[
        { value: 'none', label: 'Theme text' },
        { value: 'primary', label: 'Follow primary' },
        { value: 'fixed', label: 'Fixed' },
      ]}
    />
  );
  return (
    <div className="space-y-2">
      {modes}
      {mode === 'fixed' ? picker : null}
    </div>
  );
}
