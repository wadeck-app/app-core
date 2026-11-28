import React from 'react';
import { render } from '@testing-library/react';
import { useNotifier } from '@wadeck-app/dsl-renderer';
import { describe, expect, it, vi } from 'vitest';
import { ShellNotifier } from './ShellNotifier.js';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@wadeck-app/dsl-ui', async (importOriginal) => ({ ...(await importOriginal<typeof import('@wadeck-app/dsl-ui')>()), useToast: () => toast }));

function Fire({ notification }: { notification: Parameters<ReturnType<typeof useNotifier>>[0] }): null {
  const notify = useNotifier();
  React.useEffect(() => notify(notification), [notify, notification]);
  return null;
}

const fire = (notification: Parameters<ReturnType<typeof useNotifier>>[0]) =>
  render(
    <ShellNotifier>
      <Fire notification={notification} />
    </ShellNotifier>,
  );

describe('ShellNotifier', () => {
  it('a failed source (transient) is an error toast that leaves by itself', () => {
    fire({ kind: 'error', message: 'relay unreachable', status: 502, transient: true });
    expect(toast.error).toHaveBeenCalledWith('The action failed (HTTP 502): relay unreachable', { autoDismiss: true });
  });

  it('a failed action stays until it is clicked away', () => {
    toast.error.mockClear();
    fire({ kind: 'error', message: 'not-found', action: 'clear' });
    expect(toast.error).toHaveBeenCalledWith('Action "clear" failed: not-found', undefined);
  });
});
