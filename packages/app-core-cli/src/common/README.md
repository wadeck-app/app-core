# common

Helpers several commands share. Imports nothing from the other folders of `src`.

- `outputDir.ts`: `OUTPUT_DIR`, the folder `package` writes (`dist-module`).
- `validate.ts`: manifest file validation with the SDK schema.
- `bundledPublic.ts`: finds the bundled frontend (`dist/public`) from any file, bundled or not (`bundledPublic.test.ts`).
- `hiddenPrompt.ts`: reads a secret from the terminal without echo (`hiddenPrompt.test.ts`).
- `dataCopy.ts`: copies a module's data folder between config dirs (`dataCopy.test.ts`).
