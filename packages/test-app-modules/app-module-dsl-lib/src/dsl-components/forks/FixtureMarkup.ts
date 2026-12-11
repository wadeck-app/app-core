/**
 * @fork
 * @upstream none
 * @lacks the fixture needs plain elements with fixed ids and class names that the end-to-end tests look up in the page; no dsl-ui component carries them
 * @considered Badge, Text
 */
import { createElement } from 'react';
import { useParams } from 'react-router-dom';
// A deep dsl-ui import, as entriesGenerator output uses: `package` maps it to the shared dsl-ui.
import { Badge } from '@wadeck-app/dsl-ui/dist/components/display/Badge.js';

// Printed by every component, so tests can tell which build of the fixture is on screen.
const LABEL = 'v1';

export function Hello({ who }: { who: string }) {
  return createElement(
    'div',
    { className: 'dsllib-fixture-hello' },
    createElement('span', { id: 'dsllib-hello' }, `${LABEL} hello ${who}`),
    createElement(Badge, { label: 'dsl-ui-badge', variant: 'success' }),
  );
}

export function RouteParam({ id }: { id: string }) {
  const params = useParams();
  return createElement('p', { id: 'dsllib-route-param' }, `${LABEL} item=${id} hook=${params.id}`);
}

export function NavbarStat({ text }: { text: string }) {
  return createElement('span', { id: 'dsllib-navbar', className: 'dsllib-fixture-navbar' }, `${LABEL} navbar ${text}`);
}

export function OverlayBox({ text }: { text: string }) {
  return createElement('div', { id: 'dsllib-overlay', className: 'dsllib-fixture-overlay' }, `${LABEL} overlay ${text}`);
}

// Used by views that exercise the shell's per-widget error boundary.
export function Boom() {
  throw new Error(`${LABEL} fixture boom`);
}
