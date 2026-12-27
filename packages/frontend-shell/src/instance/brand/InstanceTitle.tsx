import { useEffect } from 'react';
import { composeTitle } from '../model/titleCompose.js';
import { useEffectiveInstance } from '../model/useInstance.js';

// The title the page itself gave (index.html's, or what a page set later), without the prefix: the preview of the control shows it.
let baseTitle = typeof document === 'undefined' ? '' : document.title;
export const currentBaseTitle = (): string => baseTitle;

// Puts the prefix on EVERY document.title: the one of index.html and any a page sets later (watched on <title>).
export function InstanceTitle(): null {
  const prefix = useEffectiveInstance().titlePrefix;
  useEffect(() => {
    let applied: string | undefined;
    const apply = (): void => {
      if (document.title === applied) {
        return;
      }
      baseTitle = document.title;
      applied = composeTitle(prefix, baseTitle);
      document.title = applied;
    };
    apply();
    const titleElement = document.querySelector('title');
    const observer = new MutationObserver(apply);
    if (titleElement !== null) {
      observer.observe(titleElement, { childList: true, characterData: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      document.title = baseTitle;
    };
  }, [prefix]);
  return null;
}
