import { useRootSurfaceStep } from '@wadeck-app/dsl-ui';
import { useSurfaceDepth } from './surfaceDepth.js';

// Puts the stored surface depth on <html> (--surface-step) for the whole app, modules and portals included.
export function SurfaceDepthApplier(): null {
  const [depth] = useSurfaceDepth();
  useRootSurfaceStep(depth);
  return null;
}
