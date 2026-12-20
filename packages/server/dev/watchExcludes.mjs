// Which folders `npm run dev:all` keeps out of the server's `tsx watch` (see test/watchExcludes.test.ts for why).
// Plain .mjs: scripts/dev-all.mjs runs under node without a build. Globs are absolute with forward slashes, the form tsx matches.

const toGlobPath = (p) => p.replaceAll('\\', '/');
const folderName = (p) => p.slice(p.lastIndexOf('/') + 1);
const folderOf = (p) => toGlobPath(p).replace(/\/[^/]*$/, '');

export function serverWatchExcludes({ globalNodeModules, registryEntries, configRoot, workspaceRoot }) {
  const globs = [];
  // Every build folder of a module (`package` writes dist-module/) of the workspace: a module registered after the watch started is covered too.
  if (workspaceRoot !== undefined && workspaceRoot !== '') {
    globs.push(`${toGlobPath(workspaceRoot)}/**/dist-module/**`);
  }
  if (globalNodeModules !== undefined && globalNodeModules !== '') {
    globs.push(`${toGlobPath(globalNodeModules)}/**`);
  }
  // Every CLI keeps the copy of its modules under <config root>/<cli>/app-module: out of the watch whether or not it is registered yet.
  if (configRoot !== undefined && configRoot !== '') {
    globs.push(`${toGlobPath(configRoot)}/*/app-module/**`);
  }
  for (const entry of registryEntries) {
    const source = entry.source;
    if (source?.type === 'file' && typeof source.path === 'string' && source.path !== '') {
      const folder = folderOf(source.path);
      // A module installed by its CLI sits in <config>/<cli>/app-module/[<id>/]<version>: a later version is a new folder, so exclude them all.
      const parent = folderOf(folder);
      const grandParent = folderOf(parent);
      if (folderName(parent) === 'app-module') {
        globs.push(`${parent}/**`);
      } else if (folderName(grandParent) === 'app-module') {
        globs.push(`${grandParent}/**`);
      } else {
        globs.push(`${folder}/**`);
      }
    }
  }
  return [...new Set(globs)];
}
