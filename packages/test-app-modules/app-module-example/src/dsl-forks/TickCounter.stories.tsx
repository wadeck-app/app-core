import { TickCounter } from './TickCounter.js';

// One story per state the counter can be in. The stream is the module's own route: without a server the counter stays in its first state, "waiting" and "reconnecting".
export default { title: 'TickCounter', component: TickCounter };

export const Waiting = { render: () => <TickCounter /> };
