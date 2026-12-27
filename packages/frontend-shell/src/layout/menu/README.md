# layout/menu

The side menu: its model from the loaded modules, the module logo, and what the user chose about it (collapsed, tab order, hidden modules).

- `navModel.ts`: pages and modules of the menu from the loaded modules (`navModel.test.ts`).
- `NavSettings.tsx`: dialog to reorder and hide module tabs.
- `Logo.tsx`: initials of a module on the color of its id (`Logo.test.tsx`).
- `useMenuCollapsed.ts`: whether the user hid the side menu of a page, per browser.
- `useTabOrder.ts`: the module tab order the user chose.
