# views

What `check` says about the views of a module: known components and keys, icons, props types, stylesheet.

- `viewDiagnostics.ts`: judges `$type`, keys and host contexts of a view against the bundled shell (`build-info.json`); `loadViewCheckContext`.
- `iconNames.ts`: the icon names a view may write, read from the dsl-ui installed in the module.
- `componentTypes.ts`: the TypeScript type of each component's props, for the typed binding check (`componentTypes.test.ts`).
- `unusedStylesheet.ts`: warns when the lib stylesheet carries classes no component uses (`unusedStylesheet.test.ts`).
