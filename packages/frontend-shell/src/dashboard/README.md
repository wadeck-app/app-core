# dashboard

The dashboard page: a lattice of 100px square cells where the user drops widgets on any cell.

- `Dashboard.tsx`: the page (grid, drag targets, module widgets); `Dashboard.test.tsx`, `Dashboard.features.test.tsx`.
- `DashboardBar.tsx`: sticky strip with the module filter, data age, refresh and the ways back (hidden widgets, custom layout).
- `WidgetCell.tsx`, `WidgetFrame.tsx`, `WidgetToolbar.tsx`: grid cell of a widget, its tile (header, grip) and its tools.
- `DragGuides.tsx`: the cells drawn under the widgets while one is dragged.
- `OverlayWidgets.tsx`: shell slot `widget/overlay`, mounted once at the app root.
- `dashboardLayout.ts`: pure placement maths (drop, make room, snap to cell).
- `useDashboardState.ts`: hidden widgets and custom layout, kept in localStorage.
- `useGridColumns.ts`, `useRowsToFit.ts`: columns that fit the width, rows a content needs.
- `useWidgetDrag.ts`: pointer drag of a widget, with page scroll near the window edges.
