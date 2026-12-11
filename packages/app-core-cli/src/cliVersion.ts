// The version of this app-core-cli: injected when the CLI is bundled (CI writes the published calver); a run from sources has none.
declare const __APP_CORE_CLI_VERSION__: string;
export const CLI_VERSION: string = typeof __APP_CORE_CLI_VERSION__ !== 'undefined' ? __APP_CORE_CLI_VERSION__ : '0.0.0-dev';
