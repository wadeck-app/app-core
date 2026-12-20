// A notice the user closed stays closed in this tab: its id is kept in sessionStorage, so a module that pushes the same id again (after a reload, or on
// its next poll) does not bring it back. A new event needs a new id.
export const CLOSED_ALERTS_KEY = 'app-core.alerts.closed';
export const CLOSED_ALERTS_MAX = 200;

let warned = false;
export function resetClosedAlertsWarning(): void {
  warned = false;
}
function warnOnce(why: string): void {
  if (!warned) {
    warned = true;
    console.warn(`[app-core] closed alerts are not remembered (sessionStorage "${CLOSED_ALERTS_KEY}": ${why}): a notice you close comes back when its module pushes it again. Allow sessionStorage for this site to keep them closed.`);
  }
}

function read(): string[] {
  try {
    const raw = sessionStorage.getItem(CLOSED_ALERTS_KEY);
    if (raw === null) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`${CLOSED_ALERTS_KEY} does not hold a list`);
    }
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch (error) {
    warnOnce(error instanceof Error ? error.message : String(error));
    return [];
  }
}

export function isAlertClosed(id: string): boolean {
  return read().includes(id);
}

export function rememberClosedAlert(id: string): void {
  const ids = read().filter((known) => known !== id);
  ids.push(id);
  try {
    sessionStorage.setItem(CLOSED_ALERTS_KEY, JSON.stringify(ids.slice(-CLOSED_ALERTS_MAX)));
  } catch (error) {
    warnOnce(error instanceof Error ? error.message : String(error));
  }
}
