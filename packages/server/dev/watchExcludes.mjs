// Which folders `npm run dev:all` keeps out of the server's `tsx watch` (see test/watchExcludes.test.ts for why).
// Plain .mjs: scripts/dev-all.mjs runs under node without a build. Globs are absolute with forward slashes, the form tsx matches.

const toGlobPath = (p) => p.replaceAll('\\', '/');
const folderName = (p) => p.slice(p.lastIndexOf('/') + 1);
const folderOf = (p) => toGlobPath(p).replace(/\/[^/]*$/, '');

export function serverWatchExcludes({ globalNodeModules, registryEntries }) {
  const globs = [];
  if (globalNodeModules !== undefined && globalNodeModules !== '') {
    globs.push(`${toGlobPath(globalNodeModules)}/**`);
  }
  for (const entry of registryEntries) {
    const source = entry.source;
    if (source?.type === 'file' && typeof source.path === 'string' && source.path !== '') {
      const folder = folderOf(source.path);
      // A module installed by its CLI sits in <config>/<id>/app-module/<version>: a later version is a new folder, so exclude them all.
      globs.push(folderName(folderOf(folder)) === 'app-module' ? `${folderOf(folder)}/**` : `${folder}/**`);
    }
  }
  return [...new Set(globs)];
}
