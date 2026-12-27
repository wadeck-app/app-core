# shell

Browser `shell` subpath: reaches what only the shell holds (the PIN-aware fetcher and the PIN dialog), so a component can call a route declared `effect: 'sensitive'`.

- `shell.ts`: `appFetcher` and `elevate`, talking to the shell through a key of `globalThis`.
- `shell.test.ts`: tests of `shell.ts`.
