import { useEffect, useState } from 'react';
import { getErrorMessage } from '#src/http/errors.js';
import type { Crumb } from './navHelpers.js';

// The text at `field` of the answer, or why there is none.
function readLabel(body: unknown, field: string): { label: string } | { problem: string } {
  let value = body;
  for (const name of field.split('.')) {
    value = typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;
  }
  return typeof value === 'string' && value.trim() !== '' ? { label: value } : { problem: `the answer has no non-empty text at "${field}"` };
}

const warned = new Set<string>();

// The crumbs with the names the modules give (manifest `crumb`). Read again at each page change, so a rename shows; the last name read
// stands meanwhile. One that cannot be read keeps the label made from the address, and the console says why once.
export function useCrumbLabels(crumbs: Crumb[], pathname: string): Crumb[] {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const sources = JSON.stringify(crumbs.flatMap((c) => (c.source === undefined ? [] : [c.source])));

  useEffect(() => {
    const controller = new AbortController();
    for (const { url, field } of JSON.parse(sources) as NonNullable<Crumb['source']>[]) {
      const key = `${url}|${field}`;
      void (async () => {
        let problem: string;
        try {
          const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
          const read = res.ok ? readLabel(await res.json(), field) : { problem: `answered ${res.status}` };
          if ('label' in read) {
            setLabels((prev) => (prev[key] === read.label ? prev : { ...prev, [key]: read.label }));
            return;
          }
          problem = read.problem;
        } catch (err) {
          if (controller.signal.aborted) {
            return;
          }
          problem = getErrorMessage(err);
        }
        setLabels((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)));
        if (!warned.has(`${key}|${problem}`)) {
          warned.add(`${key}|${problem}`);
          console.warn(`[app-core] the breadcrumb keeps the value of the address: GET ${url}: ${problem}. Fix the route or the "crumb" in the manifest of that module.`);
        }
      })();
    }
    return () => controller.abort();
  }, [sources, pathname]);

  return crumbs.map((c) => {
    const label = c.source === undefined ? undefined : labels[`${c.source.url}|${c.source.field}`];
    return label === undefined ? c : { ...c, label };
  });
}
