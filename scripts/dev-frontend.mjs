// The frontend of dev:all: a "starting" page on the port of Vite while the component registry is generated, then Vite.
// Arguments are passed to Vite.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5173;

const page = '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>app-core is starting</title>'
  + '<body style="font-family:sans-serif;padding:3rem"><h1>app-core is starting</h1>'
  + '<p>The interface is being prepared (several minutes after a dsl update, seconds otherwise). This page reloads by itself.</p>'
  + '<p>Progress: the [frontend] lines of the job log (orch logs --job app-core).</p>';
const placeholder = http.createServer((_req, res) => {
  res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '5' });
  res.end(page);
});
placeholder.on('error', (err) => {
  console.error(`[dev-frontend] ERROR: cannot listen on port ${PORT} (${err.message}). Stop what holds it, then start again.`);
  process.exit(1);
});

const run = (args, cwd) => new Promise((done) => {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
  child.on('error', (err) => {
    console.error(`[dev-frontend] ERROR: cannot start ${args[0]}: ${err.message}`);
    done(1);
  });
  child.on('exit', (code) => done(code ?? 1));
});

await new Promise((done) => placeholder.listen(PORT, 'localhost', done));
const prepared = await run([resolve(root, 'scripts/generate-entries.mjs')], root);
if (prepared !== 0) {
  console.error(`[dev-frontend] ERROR: the component registry could not be generated (exit ${prepared}, see the lines above).`);
  process.exit(prepared);
}
placeholder.closeAllConnections();
await new Promise((done) => placeholder.close(done));
process.exit(await run([resolve(root, 'node_modules/vite/bin/vite.js'), ...process.argv.slice(2)], resolve(root, 'packages/frontend-shell')));
