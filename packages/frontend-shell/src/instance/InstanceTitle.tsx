import { useEffect } from 'react';
import { useAbTest } from '@wadeck-app/dsl-ui';
import { useDockTests } from '../useDockTests.js';
import { composeTitle, type TitleVariant } from './titleCompose.js';
import { instanceOf, useInstanceState } from './useInstance.js';

// A/B "Instance title": how the prefix of instance.json is put on every document title.
export function useTitleVariant(): TitleVariant {
  const test = useAbTest<TitleVariant>({
    id: 'instance-title',
    label: 'Instance title',
    initial: 'bracket',
    options: {
      bracket: { label: '[dev] title', hint: 'Prefix in square brackets before the title.' },
      paren: { label: '(dev) title', hint: 'Prefix in parentheses before the title.' },
      dot: { label: 'dev · title', hint: 'Prefix and a middle dot before the title.' },
      emoji: { label: 'emoji title', hint: 'A tool emoji, then the prefix, before the title.' },
      suffix: { label: 'title [dev]', hint: 'Prefix in square brackets after the title.' },
    },
  });
  useDockTests([test]);
  return test.value;
}

// Puts the prefix on EVERY document.title: the one of index.html and any a page sets later (watched on <title>).
export function InstanceTitle(): null {
  const variant = useTitleVariant();
  const prefix = instanceOf(useInstanceState()).titlePrefix;
  useEffect(() => {
    if (prefix === undefined) {
      return;
    }
    let base = document.title;
    let applied = '';
    const apply = (): void => {
      if (document.title === applied) {
        return;
      }
      base = document.title;
      applied = composeTitle(variant, prefix, base);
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
      document.title = base;
    };
  }, [variant, prefix]);
  return null;
}
