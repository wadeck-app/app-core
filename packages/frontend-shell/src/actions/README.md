# actions

The action types the shell gives to the pages it renders (what a button or a source can trigger).

- `httpActionTypes.ts`: re-exports `createActionTypes` from the SDK (`host-types`), the one source for the shell and any other host (`httpAction.runner.test.tsx`).
- `useActionTypes.ts`: the action types for the page in effect: `http` and `get` over the fetcher in effect (a scenario's included), `navigate` over the router (`useActionTypes.test.tsx`).
