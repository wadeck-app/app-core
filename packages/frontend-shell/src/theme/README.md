# theme

Theme of the shell: palettes, density and surface depth, chosen in the top bar and stored in this browser.

- `palettes.ts`, `palettes.css`: palette list and storage; one css block per palette and mode (tests keep both equal).
- `PaletteApplier.tsx`, `PaletteList.tsx`: apply the stored palette; the picker list.
- `density.ts`, `DensityApplier.tsx`: density levels and their tokens.
- `surfaceDepth.ts`, `SurfaceDepthApplier.tsx`: "Surface depth" percent, applied as `--surface-step`.
- `ThemeControls.tsx`: the merged theme button of the top bar.
