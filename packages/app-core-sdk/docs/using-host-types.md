# Using the typed sources and actions outside the shell

`@wadeck-app/app-core-sdk/host-types` is the browser subpath holding the `$type: http` source, the `$type: sse` source (`createSseSourceType()`, needs no fetcher; keys in `module-authoring.md`) and the `http` / `get` / `navigate` action types the shell runs. A standalone page (no shell) imports them instead of copying them; the shell and `app-core-cli check` use the same code.

`@wadeck-app/dsl-renderer` is needed for its types only (optional peer dependency); the subpath has no React and no router import.

## Host inputs

| Input | Used by | Notes |
|---|---|---|
| `fetcher: Fetcher` (type exported by `host-types`: `(url, params?, body?, headers?) => Promise<unknown>`, the parsed answer) | `createHttpSourceType`, `createActionTypes` | Auth, PIN and CSRF are the fetcher's job. |
| `navigate(path, { replace })` | `createActionTypes(fetcher, { navigate })` | react-router's `useNavigate` fits. Without it a `$type: navigate` action rejects with a message naming this input. |

## Example

```tsx
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import { createActionTypes, createHttpSourceType } from '@wadeck-app/app-core-sdk/host-types';

const navigate = useNavigate();
const sourceTypes = useMemo(() => ({ http: createHttpSourceType(fetcher) }), [fetcher]);
const actionTypes = useMemo(() => createActionTypes(fetcher, { navigate: (path, options) => void navigate(path, options) }), [fetcher, navigate]);

<GenericPageRunner yamlText={yaml} registry={registry} fetcher={fetcher} sourceTypes={sourceTypes} actionTypes={actionTypes} />;
```

Keep the two objects stable between renders (`useMemo`): a new object per render restarts the sources.

## Also exported

The descriptors (`HTTP_SOURCE_KEYS`, `validateHttpSource`, `httpSourceTypeOf`, `HTTP_ACTION`, `GET_ACTION`, `NAVIGATE_ACTION`) and the helpers (`buildHttpUrl`, `splitMethod`, `isAppPath`, `parseDurationMs`) for tooling that checks views without running them.
