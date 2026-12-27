// Host types: the typed `$type: http` source and the `http` / `get` / `navigate` action types, with no React and no router.
// Browser subpath `@wadeck-app/app-core-sdk/host-types` (bundled from this file); see docs/using-host-types.md.
export { HTTP_SOURCE_KEYS, buildHttpUrl, httpSourceTypeOf, parseDurationMs, validateHttpSource } from './hostTypes/httpSource.js';
export type { BuiltUrl, Problem, TypeExpr } from './hostTypes/httpSource.js';
export { GET_ACTION, HTTP_ACTION, NAVIGATE_ACTION, isAppPath, splitMethod } from './hostTypes/httpAction.js';
export type { HttpActionDescriptor } from './hostTypes/httpAction.js';
export { createHttpSourceType, forgetRememberedSources } from './hostTypes/httpSourceType.js';
export { createActionTypes } from './hostTypes/httpActionTypes.js';
export type { ActionHost } from './hostTypes/httpActionTypes.js';
export type { Fetcher } from './hostTypes/fetcher.js';
