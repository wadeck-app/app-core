/**
 * @fork
 * @upstream LiveValue
 * @lacks A text that follows a server-sent event stream by itself (opens the stream, shows the last value, says when it reconnects, closes it on unmount); the YAML sources poll or load once, they do not hold a stream open.
 * @considered Text, LiveToggle, StatTile, Spinner
 */
import { useEffect, useState } from 'react';
import { Text } from '@wadeck-app/dsl-ui';
import { EVENTS_URL, parseTickEvent } from '../commons/items.js';

export function TickCounter() {
  const [tick, setTick] = useState<number | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const source = new EventSource(EVENTS_URL);
    source.onmessage = (event) => {
      setTick(parseTickEvent(event.data).tick);
      setConnected(true);
    };
    // EventSource reconnects by itself, also after the module was updated; only say so.
    source.onerror = () => setConnected(false);
    // Without this the browser keeps the connection (and the module's stream) open after the unmount.
    return () => source.close();
  }, []);

  return <Text text={`${tick === null ? 'ticks: waiting' : `ticks: ${tick}`}${connected ? '' : ' (reconnecting)'}`} />;
}
