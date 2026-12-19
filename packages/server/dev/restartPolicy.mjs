// When dev:all should restart a service whose port stopped answering. `tsx watch` stays alive after the server it runs crashes (it waits for a
// file change), so no child exits: the only signal is the port. Pure (no timers, no process): the caller feeds the probe and the clock.
//   none       nothing to do
//   restart    kill the service and start it again (attempt N of M)
//   give-up    the attempts are used up: say so, once, and leave the service alone
//   recovered  the port listens again after being down: say so
export function createRestartPolicy({ graceMs, maxAttempts, backoffMs }) {
  let downSince;
  let attempts = 0;
  let nextAllowedAt = 0;
  let gaveUp = false;

  return {
    check({ listening, now }) {
      if (listening) {
        const wasDown = downSince !== undefined;
        downSince = undefined;
        attempts = 0;
        nextAllowedAt = 0;
        gaveUp = false;
        return wasDown ? { action: 'recovered' } : { action: 'none' };
      }
      downSince ??= now;
      if (gaveUp || now - downSince < graceMs || now < nextAllowedAt) {
        return { action: 'none' };
      }
      if (attempts >= maxAttempts) {
        gaveUp = true;
        return { action: 'give-up', of: maxAttempts };
      }
      attempts += 1;
      // The grace counts again after a restart: the new process needs time to listen.
      downSince = now;
      nextAllowedAt = now + (backoffMs[attempts - 1] ?? backoffMs[backoffMs.length - 1] ?? 0);
      return { action: 'restart', attempt: attempts, of: maxAttempts };
    },
  };
}
