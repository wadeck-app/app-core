# instance/model

What is stored, loaded and computed.

- `useInstance.tsx`: loads `instance.json` and merges the user's choices over it (`instance.outage.test.tsx`; the control is tested in `../brand/instance.test.tsx`).
- `instanceSettings.ts`: the user's choices in `localStorage`, their limits and sizes (`instanceSettings.test.ts`).
- `instanceColor.ts`: readable text color on the chosen color (`instanceColor.test.ts`).
- `colorSpace.ts`: hex, rgb and hsv conversions of the picker (`colorSpace.test.ts`).
- `titleCompose.ts`: composes the document title from prefix and page title (`titleCompose.test.ts`).
