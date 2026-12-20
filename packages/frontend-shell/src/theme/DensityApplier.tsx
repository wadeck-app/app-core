import { useEffect } from 'react';
import { DENSITY_LEVELS, DENSITY_TOKENS, useDensity } from './density.js';

// Puts the tokens of the stored density on <html> for the whole app, modules and portals included; the default level puts none.
export function DensityApplier(): null {
  const [level] = useDensity();
  useEffect(() => {
    const root = document.documentElement;
    const names = new Set(DENSITY_LEVELS.flatMap((l) => Object.keys(DENSITY_TOKENS[l])));
    names.forEach((name) => root.style.removeProperty(name));
    for (const [name, value] of Object.entries(DENSITY_TOKENS[level])) {
      root.style.setProperty(name, value);
    }
    return () => names.forEach((name) => root.style.removeProperty(name));
  }, [level]);
  return null;
}
