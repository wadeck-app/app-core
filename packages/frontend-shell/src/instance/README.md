# instance

The identity of this app-core instance: the label of the top bar and the title prefix of the tab, from `instance.json` and the user's own choices in this browser.

- `useInstance.tsx`: loads `instance.json` and merges the user's choices over it (`instance.test.tsx`, `instance.outage.test.tsx`).
- `instanceSettings.ts`: the user's choices in `localStorage`, their limits and sizes (`instanceSettings.test.ts`).
- `instanceColor.ts`: readable text color on the chosen color (`instanceColor.test.ts`).
- `colorSpace.ts`: hex, rgb and hsv conversions of the picker (`colorSpace.test.ts`).
- `titleCompose.ts`: composes the document title from prefix and page title (`titleCompose.test.ts`).
- `InstanceTitle.tsx`: puts the prefix on every `document.title`.
- `InstanceBrand.tsx`: the brand of the top bar.
- `BrandText.tsx`: the brand text with its color, size and weight.
- `InstanceNotice.tsx`: visible error when `instance.json` is refused.
- `InstanceControl.tsx`: the top bar entry that opens the configuration popover.
- `InstanceColumns.tsx`: the two-column layout of that popover.
- `LabelSection.tsx`, `TitleSection.tsx`, `ColourSection.tsx`: its label, title and colour sections.
- `ResetRow.tsx`: reset to the defaults.
- `InstancePreview.tsx`: what the tab and the top bar will show, as typed.
- `CheckedText.tsx`: text field that stores only valid input and says why when not.
- `ColorArea.tsx`: saturation and brightness square with a hue slider.
