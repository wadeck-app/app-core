import * as fs from 'node:fs';
import * as path from 'node:path';

// Where `dist/public` (the built frontend, copied by scripts/bundle.mjs) can be, seen from the file that looks for it. Walks up from `from` to the
// folder of the package (the one with a package.json) and tries `<dir>/public` (the bundle sits in dist/, next to public/) then `<dir>/dist/public`
// (run from the sources, or from the unbundled tsc output in a sub-folder of dist/). Independent of how deep the calling file is.
export function publicDirCandidates(from: string): string[] {
  const candidates: string[] = [];
  let dir = path.resolve(from);
  for (;;) {
    candidates.push(path.join(dir, 'public'), path.join(dir, 'dist', 'public'));
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return candidates;
}

// The first candidate holding `marker` (a path inside public/); none: `file` is undefined and `candidates` says what was tried.
export function findInPublic(from: string, marker: string): { file: string | undefined; candidates: string[] } {
  const candidates = publicDirCandidates(from).map((dir) => path.join(dir, marker));
  return { file: candidates.find((candidate) => fs.existsSync(candidate)), candidates };
}

// The bundled frontend folder (the one with an index.html). None found: the nearest candidate, so the caller's "not found at <dir>" error names a place.
export function bundledPublicDir(from: string): string {
  const { file, candidates } = findInPublic(from, 'index.html');
  return path.dirname(file ?? candidates[0]!);
}
