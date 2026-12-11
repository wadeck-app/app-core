// Source of the dsl-lib fixture bundle: `app-core-cli package` builds it into dist-module/dsl-lib/entries.mjs.
// It default-exports the ComponentRegistryEntry[] the shell registers under this module's id ("dsl-lib").
import { createElement } from 'react';
import { resolveExpressionValue } from '@wadeck-app/dsl-renderer';
import { Boom, Hello, NavbarStat, OverlayBox, RouteParam } from './forks/FixtureMarkup.js';

type RenderProps = { node: Record<string, unknown>; ctx: Parameters<typeof resolveExpressionValue>[1] };

export default [
  {
    name: 'Hello',
    category: 'atomic',
    tags: [],
    render: ({ node, ctx }: RenderProps) => createElement(Hello, { who: String(resolveExpressionValue(node['who'], ctx) ?? '') }),
  },
  {
    name: 'RouteParam',
    category: 'atomic',
    tags: [],
    render: ({ node, ctx }: RenderProps) => createElement(RouteParam, { id: String(resolveExpressionValue(node['id'], ctx) ?? '') }),
  },
  {
    name: 'NavbarStat',
    category: 'atomic',
    tags: [],
    render: ({ node, ctx }: RenderProps) => createElement(NavbarStat, { text: String(resolveExpressionValue(node['text'], ctx) ?? '') }),
  },
  {
    name: 'OverlayBox',
    category: 'atomic',
    tags: [],
    render: ({ node, ctx }: RenderProps) => createElement(OverlayBox, { text: String(resolveExpressionValue(node['text'], ctx) ?? '') }),
  },
  {
    name: 'Boom',
    category: 'atomic',
    tags: [],
    render: () => createElement(Boom),
  },
];
