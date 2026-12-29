# hostTypes

Browser `host-types` subpath: the typed `$type: http` and `$type: sse` sources and the `http`, `get`, `navigate` action types, with no React and no router.

- `host-types.ts`: entry of the subpath, re-exports the files below.
- `fetcher.ts`: the `Fetcher` type the host provides to reach the server.
- `httpSource.ts`: keys, check and url builder of the `http` source.
- `httpSource.test.ts`: tests of `httpSource.ts`.
- `httpSourceType.ts`: `createHttpSourceType`, the source type for dsl-renderer.
- `httpSourceType.test.ts`: tests of `httpSourceType.ts`.
- `sseSource.ts`: keys, check and data shape of the `sse` source.
- `sseSourceType.ts`: `createSseSourceType`, the source type for dsl-renderer.
- `sseSourceType.test.ts`: tests of both `sse` files.
- `httpAction.ts`: descriptors (keys, access, check) of the `http`, `get`, `navigate` actions.
- `httpAction.test.ts`: tests of `httpAction.ts`.
- `httpActionTypes.ts`: `createActionTypes`, the action types for dsl-renderer.
- `httpActionTypes.test.ts`: tests of `httpActionTypes.ts`.
- `subpath.test.ts`: checks the built `host-types` bundle.
