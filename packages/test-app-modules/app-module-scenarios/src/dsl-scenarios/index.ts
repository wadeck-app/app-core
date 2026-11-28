import { defineScenarios } from '@wadeck-app/app-core-sdk/scenarios';
import type { Item } from '../commons/items.js';

export default defineScenarios([
  {
    id: 'two-pending',
    label: 'Two pending',
    hint: 'Two items waiting for approval; Approve all marks them approved.',
    pages: ['/items'],
    create: () => {
      const items: Item[] = [
        { id: 'm1', name: 'Mock one', status: 'pending' },
        { id: 'm2', name: 'Mock two', status: 'pending' },
      ];
      return {
        routes: {
          'GET /api/modules/scn-demo/items': () => ({ body: { items }, delayMs: 200 }),
          'POST /api/modules/scn-demo/items/approve': () => {
            for (const item of items) {
              item.status = 'approved';
            }
            return { body: { ok: true } };
          },
        },
      };
    },
  },
  {
    id: 'relay-error',
    label: 'Backend error',
    pages: ['/items'],
    create: () => ({ routes: { 'GET /api/modules/scn-demo/items': () => ({ status: 502, body: { message: 'relay unreachable (mock)' } }) } }),
  },
]);
