import { buildServer, type BuildServerOptions } from './server.js';
import { MIN_CHECKER_CLI } from './checker/checkerGate.js';
import { parsePortEnv, resolvePort } from './config/port.js';
import { removePortFile, writePortFile } from './config/portFile.js';

export interface RunningServer {
  port: number;
  stop(): Promise<void>;
}

// Single start sequence shared by the dev entry point (index.ts) and `app-core-cli serve`:
// listen on the configured port, then publish server.port.json for Orchestrator's portFile liveness.
// `port` wins over APP_CORE_PORT (an application made of one module asks for its own, next to a global app-core on 4850).
export async function startServer(opts: BuildServerOptions & { port?: number } = {}): Promise<RunningServer> {
  // The shell refuses a module checked by an app-core-cli older than MIN_CHECKER_CLI (`minChecker: false` turns it off: tests, runs from sources).
  const { server, manager } = await buildServer({ ...opts, minChecker: opts.minChecker ?? MIN_CHECKER_CLI });
  const requested = opts.port ?? resolvePort();
  await server.listen({ port: requested, host: '127.0.0.1' });
  // Port 0 asks the system for a free port: the port file and the caller need the one really bound, never 0.
  const address = server.server.address();
  const port = typeof address === 'object' && address !== null ? address.port : requested;
  // Behind a front (dev:all), clients go through the front, which holds their requests while this server restarts: the file names its port.
  writePortFile(parsePortEnv(process.env, 'APP_CORE_PUBLIC_PORT') ?? port, opts.configDir);
  return {
    port,
    stop: async () => {
      removePortFile(opts.configDir);
      // Teardown + dispose of every module first, so streaming responses end and no hook runs while
      // the server is draining; server.close() runs it again (a no-op) for the other close paths.
      await manager.shutdown();
      await server.close();
    },
  };
}
