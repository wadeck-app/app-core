import type { Plugin } from 'vite';

export function stampFile(repoRoot: string): string;
export function entriesInputsKey(options: { repoRoot: string; appRoot: string }): string | null;
export function cachedEntriesGenerator(plugin: Plugin, options: { repoRoot: string; log?: (line: string) => void }): Plugin;
