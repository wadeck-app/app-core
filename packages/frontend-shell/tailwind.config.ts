import { createRequire } from 'node:module';
import * as path from 'node:path';
import type { Config } from 'tailwindcss';
// @ts-expect-error - plain JS preset shipped by dsl-ui, no type declarations
import dslUiPreset from '@wadeck-app/dsl-ui/tailwind-preset';

// The folder of the installed dsl-ui (its tailwind-preset is an export; its package.json may not be).
const dslUiRoot = path.dirname(createRequire(import.meta.url).resolve('@wadeck-app/dsl-ui/tailwind-preset'));

// The preset owns the generic colour mapping (primary, bg, surface, border,
// content, muted, success, danger, warning, ...) and the dark-mode selector.
export default {
  presets: [dslUiPreset],
  // The shell's own sources, and the built code of dsl-ui (not its sources: `dslUiContent` drags in the classes of its tests and stories). The classes
  // of the dsl-ui components also come prebuilt in `@wadeck-app/dsl-ui/styles.css` (main.tsx), but that sheet loads before the shell's: a utility of the
  // shell (`px-3`) would beat one of dsl-ui (`pl-9`) in the same layer, against Tailwind's order. Generated here too, in one pass, they are in the right
  // order, and the prebuilt sheet is put in a `lib` sublayer (cssTiers.mjs) so it never decides.
  content: ['./index.html', './src/**/*.{ts,tsx}', `${dslUiRoot.replace(/\\/g, '/')}/dist/**/*.js`],
  theme: {
    extend: {},
  },
  plugins: [],
} satisfies Config;
