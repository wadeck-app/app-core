import { useEffect, useState } from 'react';

// The height of the sticky sub-bar (trail row and third-level tabs), on <html>: dsl-ui's `scroll-mt-shell-bar` only knows the top bar, so a section scrolled to
// by a click would end under the sub-bar. 0px when the page has no sub-bar.
export const SUBBAR_HEIGHT_VARIABLE = '--app-shell-subbar-height';

// Keeps `variable` on <html> equal to the height of the element given to the returned ref callback: measured when it appears, again on every resize, back
// to 0px when it goes away. A callback ref, because the element comes and goes as the user changes page.
export function usePublishedHeight<T extends HTMLElement>(variable: string): (node: T | null) => void {
  const [node, setNode] = useState<T | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    if (node === null) {
      root.style.setProperty(variable, '0px');
      return undefined;
    }
    const publish = (): void => root.style.setProperty(variable, `${node.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver === 'undefined') {
      console.warn(`[app-core] ResizeObserver is not available in this browser: ${variable} keeps the height measured when the bar appeared.`);
      return () => root.style.setProperty(variable, '0px');
    }
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.setProperty(variable, '0px');
    };
  }, [node, variable]);
  return setNode;
}
