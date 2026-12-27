# config

What the server knows about its own installation: which profile it is, where its config dir is, which port it listens on, and the files it publishes there. Depends on `util/` only.

- `profile.ts`: the "dev" and "prod" profiles (config dir, port) picked by `APP_CORE_PROFILE`.
- `configDir.ts`: resolves the config dir (`APP_CORE_CONFIG_DIR` wins).
- `port.ts`: the port, `APP_CORE_PORT` override.
- `portFile.ts`: `server.port.json`, read by Orchestrator and the CLI to find a running server.
- `cliToken.ts`: the machine token file the CLI and the SDK send to register modules.
- `devFlags.ts`: A/B dock and scenarios flags of the dev entry, from the environment.
- `instance.ts`: `instance.json`, the label and colour that tell this app-core from another.
