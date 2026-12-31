// npm gives every script its own configuration as npm_config_* variables. Under `npm run <script> --prefix <package>` that includes the prefix of the
// package, which the `npm install -g` of a self-update would then install into. Run by npm, the prefix is dropped: npm finds the global one again from
// its own files. Set outside npm (NPM_CONFIG_PREFIX in the user's shell), it is the user's choice and is kept.
export function dropInheritedNpmPrefix(env: NodeJS.ProcessEnv): void {
  if (env['npm_lifecycle_event'] === undefined && env['npm_command'] === undefined) {
    return;
  }
  for (const key of Object.keys(env).filter((name) => /^npm_config_(global_)?prefix$/i.test(name))) {
    delete env[key];
  }
}
