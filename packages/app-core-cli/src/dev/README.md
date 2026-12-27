# dev

`dev`: packages a module, serves it with the bundled frontend, rebuilds when its sources change. Depends on `common/`, `providers/`, `package/`.

- `dev.ts`: the `dev` command (`devBuildUpdate.test.ts`, `devE2e.test.ts`, `devPersistence.test.ts`, `devPort.test.ts`).
- `devDependencies.ts`: finds the modules the served module requires (`devDependencies.test.ts`).
- `watchSources.ts`: file watcher that triggers the rebuild (`--watch`, `--poll`).
