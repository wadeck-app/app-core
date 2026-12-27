# dates

How the user wants dates and times shown: settings kept in this browser, the dialog that edits them, and the formatter given to the whole app.

- `dateSettings.ts`: the settings, stored in `localStorage` and shared by the tabs; type, defaults and validation belong to dsl-ui (`dateSettings.test.ts`).
- `DateFormatContext.tsx`: provider at the root of the shell that builds the one formatter from the settings, and the control that changes them.
- `DateSettingsDialog.tsx`: the top bar button and its popover (`DateSettingsDialog.test.tsx`).
- `DateChoice.tsx`: one choice field of the popover.
- `DatePreview.tsx`: the settings shown on the current moment and on one a few minutes ago.
