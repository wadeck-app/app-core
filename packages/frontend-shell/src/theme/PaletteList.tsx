import React from 'react';
import { Check } from 'lucide-react';
import { Radio } from '@wadeck-app/dsl-ui';
import { PALETTES, usePalette, type PaletteMode } from './palettes.js';

// The palettes of a mode as a list of radios, each with a swatch of its three layers (menu bar on top, page, card on the page).
export function PaletteList({ mode }: { mode: PaletteMode }): React.ReactElement {
  const [current, choose] = usePalette(mode);
  return (
    <div role="radiogroup" aria-label={mode === 'dark' ? 'Dark palette' : 'Light palette'} className="flex flex-col gap-0.5">
      {PALETTES[mode].map((p) => (
        <label
          key={p.id}
          title={p.hint}
          className={`flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted-bg focus-within:ring-2 focus-within:ring-primary ${p.id === current ? 'bg-muted-bg font-semibold text-content' : 'text-muted'}`}
        >
          <Radio name={`palette-${mode}`} checked={p.id === current} onChange={() => choose(p.id)} className="sr-only" />
          <span aria-hidden="true" className="flex h-8 w-14 shrink-0 flex-col overflow-hidden rounded ring-1 ring-muted">
            <span className="h-2" style={{ backgroundColor: p.chrome }} />
            <span className="flex flex-1 items-center justify-center" style={{ backgroundColor: p.bg }}>
              <span className="h-3 w-9 rounded-sm" style={{ backgroundColor: p.surface }} />
            </span>
          </span>
          <span className="flex-1">{p.label}</span>
          <span aria-hidden="true" className="w-3 text-primary">{p.id === current ? <Check className="size-3" aria-hidden="true" /> : null}</span>
        </label>
      ))}
    </div>
  );
}
