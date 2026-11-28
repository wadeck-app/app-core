import type { Item } from '../commons/items.js';
export default function (ctx: { registerRoute: (m: string, p: string, h: (req: unknown, reply: { send: (b: unknown) => void }) => void) => void }): void {
  const items: Item[] = [{ id: 'r1', name: 'Real item', status: 'real' }];
  ctx.registerRoute('GET', '/items', (_req, reply) => reply.send({ items }));
  ctx.registerRoute('POST', '/items/approve', (_req, reply) => reply.send({ ok: true }));
}
