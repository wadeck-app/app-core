import { useEffect } from 'react';
import { useSurfaceDepth } from './surfaceDepth.js';

// Puts the stored surface depth on <html> (--surface-step) for the whole app, modules and portals included. dsl-ui's useRootSurfaceStep does the
// same but caps at 10: the user chose a range up to 24 (see surfaceDepth.ts), so the variable is set here.
export function SurfaceDepthApplier(): null {
  const [depth] = useSurfaceDepth();
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--surface-step', `${depth}%`);
    return () => {
      root.style.removeProperty('--surface-step');
    };
  }, [depth]);
  return null;
}
