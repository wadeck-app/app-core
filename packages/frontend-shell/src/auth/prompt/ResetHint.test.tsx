import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNREACHABLE_SERVER_MESSAGE } from '#src/http/errors.js';
import { ResetHint, usePinStatus } from './ResetHint.js';

function Probe(): React.ReactElement {
  const { status, error } = usePinStatus(true);
  return <ResetHint status={status} error={error} />;
}

// "Forgot the PIN? Could not read the reset instructions: Failed to fetch" was shown while the server restarted: the reader got a browser word,
// not what to do.
describe('ResetHint when the server does not answer', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('says the server does not answer and what to do, not the word of the browser', async () => {
    render(<Probe />);
    await waitFor(() => expect(screen.getByText(/Could not read the reset instructions/)).toBeInTheDocument());
    const text = screen.getByText(/Could not read the reset instructions/).textContent ?? '';
    expect(text).toContain(UNREACHABLE_SERVER_MESSAGE);
    expect(text).not.toContain('Failed to fetch');
  });
});

describe('ResetHint with the reset file', () => {
  it('offers a copy action for the path to delete', () => {
    const file = join(tmpdir(), 'config', 'dir', 'the-pin-file.json');
    render(<ResetHint status={{ resetHint: { files: [file], instruction: 'Delete this file.' } } as never} error={undefined} />);
    expect(screen.getByRole('button', { name: 'Copy the path' })).toBeInTheDocument();
  });
});
