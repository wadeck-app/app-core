import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBBAR_HEIGHT_VARIABLE, usePublishedHeight } from './usePublishedHeight';

// dsl-ui's scroll margin only knows the top bar: a rail click scrolled a section header under the sticky sub-bar (trail and tabs). The sub-bar tells its
// height to the page as a CSS variable, 0px when there is none.
describe('usePublishedHeight', () => {
  let callbacks: Array<(entries: unknown[]) => void>;
  let disconnected: number;

  beforeEach(() => {
    callbacks = [];
    disconnected = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          callbacks.push(callback);
        }
        observe(): void {}
        disconnect(): void {
          disconnected += 1;
        }
      },
    );
    document.documentElement.style.removeProperty(SUBBAR_HEIGHT_VARIABLE);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // `present`: the page has a sub-bar or not (the element comes and goes with the page).
  function Bar({ height, present = true }: { height: number; present?: boolean }) {
    const ref = usePublishedHeight<HTMLDivElement>(SUBBAR_HEIGHT_VARIABLE);
    return present ? (
      <div
        ref={(node) => {
          if (node !== null) {
            Object.defineProperty(node, 'offsetHeight', { configurable: true, value: height });
          }
          ref(node);
        }}
      />
    ) : null;
  }

  const value = (): string => document.documentElement.style.getPropertyValue(SUBBAR_HEIGHT_VARIABLE);

  it('is named so dsl-ui can read it', () => {
    expect(SUBBAR_HEIGHT_VARIABLE).toBe('--app-shell-subbar-height');
  });

  it('publishes the height at mount and again whenever the bar is resized', () => {
    render(<Bar height={77} />);
    expect(value()).toBe('77px');
    act(() => {
      callbacks[0]?.([]);
    });
    expect(value()).toBe('77px');
  });

  it('follows a bar that appears after the first render, and goes back to 0px when it goes away', () => {
    const view = render(<Bar height={60} present={false} />);
    // Said from the first render: a page with no sub-bar is 0px, never a variable that is simply missing.
    expect(value()).toBe('0px');
    view.rerender(<Bar height={60} />);
    expect(value()).toBe('60px');
    view.rerender(<Bar height={60} present={false} />);
    expect(value()).toBe('0px');
  });

  it('puts the variable back to 0px when the bar goes away (a page with no sub-bar)', () => {
    const view = render(<Bar height={77} />);
    expect(value()).toBe('77px');
    view.unmount();
    expect(value()).toBe('0px');
    expect(disconnected).toBe(1);
  });

  it('says once that it cannot follow resizes when the browser has no ResizeObserver, and still publishes the measured height', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(<Bar height={50} />);
    expect(value()).toBe('50px');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ResizeObserver'));
    warn.mockRestore();
  });
});
