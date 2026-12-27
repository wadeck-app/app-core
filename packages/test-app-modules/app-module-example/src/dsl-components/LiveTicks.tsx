import { TickCounter } from '../dsl-forks/TickCounter.js';

// Shows the tick counter pushed by the module's SSE route. A business component: it only places the TickCounter fork, which holds the stream.
// The generator reads the props from this interface; the component takes none.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface LiveTicksProps {}

/** @registryCategory atomic */
export function LiveTicks(_props: LiveTicksProps) {
  return <TickCounter />;
}
