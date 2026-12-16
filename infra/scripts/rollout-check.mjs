// Replaces all pods while requests keep coming and fails if a single one is lost.
import { spawn } from 'node:child_process';
import { Agent, request } from 'node:http';

const PATHS = ['/', '/api/health/ready'];
const CLIENTS = 8;
const target = new URL(process.env.BASE_URL ?? 'http://obdeck.localhost:8080');
// Not every resolver knows *.localhost, so the name goes into the header only.
const address = target.hostname.endsWith('.localhost') ? '127.0.0.1' : target.hostname;
const agent = new Agent({ keepAlive: true });

const get = (path) =>
  new Promise((resolve) => {
    const options = { agent, path, port: target.port, host: address, timeout: 5_000 };
    const call = request({ ...options, headers: { host: target.host } }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
      response.on('error', (error) => resolve(error.code));
    });
    call.on('timeout', () => call.destroy(new Error('timeout')));
    call.on('error', (error) => resolve(error.code ?? error.message));
    call.end();
  });

const kubectl = (...args) =>
  new Promise((resolve, reject) => {
    const context = ['--context', 'k3d-obdeck', '--namespace', 'obdeck'];
    const child = spawn('kubectl', [...context, ...args], { stdio: 'inherit' });
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`exit ${code}`)),
    );
  });

const results = new Map();
let running = true;
const clients = Array.from({ length: CLIENTS }, async (_, index) => {
  while (running) {
    const path = PATHS[index % PATHS.length];
    const key = `${path} ${await get(path)}`;
    results.set(key, (results.get(key) ?? 0) + 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
});

const deployments = [
  'deployment/obdeck-api',
  'deployment/obdeck-web',
  'deployment/obdeck-worker',
];
await kubectl('rollout', 'restart', ...deployments);
for (const deployment of deployments) {
  await kubectl('rollout', 'status', deployment, '--timeout=3m');
}
// The old pods are still shutting down.
await new Promise((resolve) => setTimeout(resolve, 10_000));
running = false;
await Promise.all(clients);
agent.destroy();

console.log(Object.fromEntries(results));
const failed = [...results.keys()].filter((key) => !/ 20[04]$/.test(key));
if (failed.length > 0) {
  console.error('Requests were lost during the update');
  process.exitCode = 1;
}
