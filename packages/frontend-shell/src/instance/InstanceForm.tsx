import React, { useEffect, useState } from 'react';
import { ButtonAction, ColorPicker, FieldText, RadioGroup, Switch } from '@wadeck-app/dsl-ui';
import { BrandText } from './BrandText.js';
import { ColorArea } from './ColorArea.js';
import { currentBaseTitle } from './InstanceTitle.js';
import { LIMITS, SIZES, isHex, patchOverrides, resetOverrides, useOverrides, validateField, type Field, type Size } from './instanceSettings.js';
import { readableTextOn } from './instanceColor.js';
import { useEffectiveInstance, useInstanceState } from './useInstance.js';
import { composeTitle } from './titleCompose.js';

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

// What the tab and the top bar will show, as typed.
export function InstancePreview(): React.ReactElement {
  const eff = useEffectiveInstance();
  return (
    <div data-instance-preview className="space-y-1 rounded-md border border-border bg-surface p-2 text-sm">
      <p className="truncate text-muted">
        Tab: <span className="text-content">{composeTitle(eff.titlePrefix, currentBaseTitle())}</span>
      </p>
      <p className="flex items-center gap-2 text-muted">
        Label: <BrandText eff={eff} />
      </p>
    </div>
  );
}

// A text field that stores what is typed while it is valid and says why it is not when it is not (never clamps, never stores a bad value).
// `value` is what is stored: when it changes from elsewhere (reset, the picker) the field shows it.
function CheckedText({ field, label, value, onValid, width }: { field: Field; label: string; value: string; onValid: (v: string) => void; width?: 'sm' | 'md' }): React.ReactElement {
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

export function TitleSection(): React.ReactElement {
  const eff = useEffectiveInstance();
  return <CheckedText field="titlePrefix" label={`Title prefix (max ${LIMITS.titlePrefix}, empty for none)`} value={eff.titlePrefix ?? ''} onValid={(v) => patchOverrides({ titlePrefix: v })} />;
}

type Mode = 'none' | 'primary' | 'fixed';

// The colour: the theme text, the primary color of the theme, or a fixed one chosen on the picker, from presets or typed.
export function ColourSection({ pickerFirst = false }: { pickerFirst?: boolean }): React.ReactElement {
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
      {pickerFirst && mode === 'fixed' ? picker : null}
      {modes}
      {!pickerFirst && mode === 'fixed' ? picker : null}
    </div>
  );
}

export function LabelSection({ pickerFirst = false, colour = true }: { pickerFirst?: boolean; colour?: boolean }): React.ReactElement {
  const eff = useEffectiveInstance();
  return (
    <div className="space-y-2">
      <CheckedText field="label" label={`Label, top left (max ${LIMITS.label})`} value={eff.label} onValid={(v) => patchOverrides({ label: v })} />
      {colour ? <ColourSection pickerFirst={pickerFirst} /> : null}
      <RadioGroup label="Size" orientation="horizontal" value={eff.size} onChange={(s) => patchOverrides({ size: s as Size })} options={SIZES.map((s) => ({ value: s, label: s }))} />
      <Switch label="Bold" checked={eff.bold} onChange={(b) => patchOverrides({ bold: b })} />
    </div>
  );
}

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

// The plain form: the preview, then every field stacked.
export function InstanceForm({ fluid = false }: { fluid?: boolean }): React.ReactElement {
  return (
    <div className={`${fluid ? 'w-full p-4' : 'w-80 max-w-[calc(100vw-2rem)] p-1'} max-h-[min(36rem,calc(100vh-6rem))] space-y-3 overflow-y-auto text-sm`} data-instance-form>
      <InstancePreview />
      <TitleSection />
      <LabelSection />
      <ResetRow />
    </div>
  );
}
