import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstanceBrand } from './InstanceBrand.js';
import { InstanceTitle } from './InstanceTitle.js';
import { InstanceNotice, InstanceProvider } from './useInstance.js';
import { readableTextOn } from './instanceColor.js';

const answer = (status: number, body: unknown): void => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));
};

const choose = (test: string, option: string): void => {
  localStorage.setItem(`ab.${test}`, option);
};

const mount = () =>
  render(
    <InstanceProvider>
      <InstanceNotice />
      <InstanceTitle />
      <b data-testid="brand">
        <InstanceBrand />
      </b>
    </InstanceProvider>,
  );

beforeEach(() => {
  document.title = 'app-core';
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.title = '';
});

describe('InstanceBrand', () => {
  it('is the plain "app-core" before the answer and without a color', async () => {
    answer(200, { label: 'app-core' });
    mount();
    expect(screen.getByTestId('brand')).toHaveTextContent('app-core');
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.getByTestId('brand').querySelector('[data-instance-brand]')).toBeNull();
  });

  const variants = ['text', 'pill', 'bar', 'tint', 'dot'];
  for (const variant of variants) {
    it(`draws the label and the color as "${variant}"`, async () => {
      choose('instance-label', variant);
      answer(200, { label: 'DEV', color: '#d97706' });
      mount();
      await waitFor(() => expect(screen.getByTestId('brand').querySelector(`[data-instance-brand="${variant}"]`)).not.toBeNull());
      expect(screen.getByTestId('brand')).toHaveTextContent('DEV');
    });
  }

  it('the pill text is the computed readable color', async () => {
    choose('instance-label', 'pill');
    answer(200, { label: 'DEV', color: '#facc15' });
    mount();
    const pill = await waitFor(() => {
      const found = screen.getByTestId('brand').querySelector<HTMLElement>('[data-instance-brand="pill"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const probe = document.createElement('i');
    probe.style.color = readableTextOn('#facc15');
    expect(pill.style.color).toBe(probe.style.color);
  });
});

describe('InstanceTitle', () => {
  it('prefixes the title of the page', async () => {
    answer(200, { label: 'DEV', titlePrefix: 'dev' });
    mount();
    await waitFor(() => expect(document.title).toBe('[dev] app-core'));
  });

  it('follows the chosen variant', async () => {
    choose('instance-title', 'suffix');
    answer(200, { label: 'DEV', titlePrefix: 'dev' });
    mount();
    await waitFor(() => expect(document.title).toBe('app-core [dev]'));
  });

  it('prefixes a title a module page sets later too, once', async () => {
    answer(200, { label: 'DEV', titlePrefix: 'dev' });
    mount();
    await waitFor(() => expect(document.title).toBe('[dev] app-core'));
    await act(async () => {
      document.title = 'Tasks';
      await Promise.resolve();
    });
    await waitFor(() => expect(document.title).toBe('[dev] Tasks'));
  });

  it('leaves the title alone without a prefix', async () => {
    answer(200, { label: 'app-core' });
    mount();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(document.title).toBe('app-core');
  });
});

describe('InstanceNotice', () => {
  it('shows the refusal, naming the file and the key, and keeps the default look', async () => {
    answer(422, { error: 'invalid-instance', message: 'C:/cfg/instance.json: "color" must be a hex color, got "red"' });
    mount();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('C:/cfg/instance.json');
    expect(alert).toHaveTextContent('"color"');
    expect(screen.getByTestId('brand')).toHaveTextContent('app-core');
    expect(document.title).toBe('app-core');
  });

  it('says in the console when the server is older than the shell', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer(404, { error: 'not-found' });
    mount();
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('answered 404')));
  });
});
