import { useEffect } from 'react';
import type { LoadedModuleSummary, ModuleFont } from '../modules/types.js';

type ModuleWithFonts = Pick<LoadedModuleSummary, 'id'> & { fonts?: ModuleFont[] };

const cssString = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// The @font-face rules of the fonts the modules ship (manifest `fonts`). `swap`: the text shows in the fallback font until the file is there.
export function fontFaceCss(modules: readonly ModuleWithFonts[]): string {
  return modules
    .flatMap((m) => m.fonts ?? [])
    .map(
      (f) =>
        `@font-face{font-family:${cssString(f.family)};font-weight:${String(f.weight)};font-style:${f.style};font-display:swap;src:url(${cssString(f.url)}) format("woff2");}`,
    )
    .join('\n');
}

// Keeps ONE <style data-app-core-fonts> in <head> equal to the fonts of the module list: replaced when the list changes, removed when no module ships a font.
export function useModuleFonts(modules: readonly ModuleWithFonts[]): void {
  const css = fontFaceCss(modules);
  useEffect(() => {
    if (css === '') {
      return undefined;
    }
    const style = document.createElement('style');
    style.dataset['appCoreFonts'] = '';
    style.textContent = css;
    document.head.appendChild(style);
    return () => style.remove();
  }, [css]);
}
