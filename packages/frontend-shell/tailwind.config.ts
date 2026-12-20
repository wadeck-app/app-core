import type { Config } from 'tailwindcss';
// @ts-expect-error - plain JS preset shipped by dsl-ui, no type declarations
import dslUiPreset from '@wadeck-app/dsl-ui/tailwind-preset';

// The preset owns the generic colour mapping (primary, bg, surface, border,
// content, muted, success, danger, warning, ...) and the dark-mode selector.
export default {
  presets: [dslUiPreset],
  // Only the shell's own sources: the classes of the dsl-ui components come prebuilt in `@wadeck-app/dsl-ui/styles.css` (imported by
  // main.tsx). Do not add dsl-ui's `dslUiContent` back: it duplicates that sheet (and drags in the classes of its tests and stories).
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
} satisfies Config;
