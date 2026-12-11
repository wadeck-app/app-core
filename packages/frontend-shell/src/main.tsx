// Imported here (not via @import inside a plain .css file): Vite resolves a
// bare `@wadeck-app/dsl-ui` specifier through the package's exports map, which
// a plain CSS @import cannot do -- it would fail with `Missing "./theme.css"
// specifier`. Must come before any of app-core's own styles so the shared
// palette layers underneath, not on top.
import '@wadeck-app/dsl-ui/theme.css';
import './index.css';
// The dark palettes (theme/palettes.ts): after the theme, so their overrides win.
import './palettes.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import { installRenderErrorReporting } from './clientReport.js';

const root = document.getElementById('root');
if (!root) {
  throw new Error('#root element not found');
}

// Before anything renders: a component that fails to render is told to the server log as well as to the console.
installRenderErrorReporting();
createRoot(root).render(<App />);
