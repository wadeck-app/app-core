// The build of each module ("<version>#<n>", server/src/modules/moduleBuild.ts) as the module list last said it. A write sends it, so the server
// refuses one made before the shell heard of an update; an answer that says another build has the list read again (a lost server event).
export const MODULE_BUILD_HEADER = 'x-app-core-module-build';

let builds = new Map<string, string>();
const listeners = new Set<() => void>();

// Called with each answer of GET /api/modules.
export function setModuleBuilds(modules: ReadonlyArray<{ id: string; build?: string }>): void {
  builds = new Map(modules.flatMap((m) => (m.build === undefined ? [] : [[m.id, m.build] as const])));
}

export function moduleBuildHeader(moduleId: string | undefined): Record<string, string> | undefined {
  const build = moduleId === undefined ? undefined : builds.get(moduleId);
  return build === undefined ? undefined : { [MODULE_BUILD_HEADER]: build };
}

export function noteAnswerBuild(moduleId: string | undefined, res: Response): void {
  const known = moduleId === undefined ? undefined : builds.get(moduleId);
  const answered = known === undefined ? null : res.headers.get(MODULE_BUILD_HEADER);
  if (answered !== null && answered !== known) {
    listeners.forEach((listener) => listener());
  }
}

export function onOtherModuleBuild(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
