# routes

The Fastify plugins of the host API that are not about auth.

- `modules.ts`: `/api/modules` (list, register, update, unregister).
- `modulesEvents.ts`: the event stream that says "the module list changed".
- `slots.ts`: `/api/slots/:id`, the contributions of a slot, wrapped in a NestedPage when they carry their own sources.
