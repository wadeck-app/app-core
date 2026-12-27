import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { RadioGroup, Slider, useTheme } from '@wadeck-app/dsl-ui';
import { TopBarPopover } from '../layout/topbar/TopBarPopover.js';
import { PaletteList } from './PaletteList.js';
import { DENSITY_LEVELS, useDensity, type Density } from './density.js';
import { CONTRAST_SAFE_DEPTH, MAX_SURFACE_DEPTH, SURFACE_DEPTH_INCREMENT, useSurfaceDepth } from './surfaceDepth.js';

// The theme control of the top bar: one button (the icon of the mode that is on); its popover holds the mode (light/dark) and the
// palettes of that mode.
export function ThemeControls(): React.ReactElement {
  const { theme, setTheme } = useTheme();
  const dark = theme === 'dark';
  const [depth, setDepth] = useSurfaceDepth();
  const [density, setDensity] = useDensity();
  return (
    <TopBarPopover icon={dark ? <Moon size={14} /> : <Sun size={14} />} label="Theme">
      <div className="min-w-60 text-sm">
        <div className="mb-3 px-2">
          <RadioGroup
            label="Mode"
            orientation="horizontal"
            value={theme}
            onChange={(mode) => setTheme(mode as 'light' | 'dark')}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </div>
        <h3 className="mb-1 px-2 font-semibold text-content">{dark ? 'Dark palette' : 'Light palette'}</h3>
        <PaletteList mode={dark ? 'dark' : 'light'} />
        <div className="mt-3 px-2">
          <Slider label="Surface depth (%)" min={0} max={MAX_SURFACE_DEPTH} step={SURFACE_DEPTH_INCREMENT} value={depth} onChange={setDepth} showValue />
          {depth > CONTRAST_SAFE_DEPTH ? <p className="mt-1 text-xs text-muted">{`Above ${CONTRAST_SAFE_DEPTH}%, the text on the deepest levels may fall under the 4.5:1 contrast.`}</p> : null}
        </div>
        <div className="mt-3 px-2">
          <RadioGroup
            label="Density"
            orientation="horizontal"
            value={density}
            onChange={(level) => setDensity(level as Density)}
            options={DENSITY_LEVELS.map((level) => ({ value: level, label: level.charAt(0).toUpperCase() + level.slice(1) }))}
          />
        </div>
      </div>
    </TopBarPopover>
  );
}
