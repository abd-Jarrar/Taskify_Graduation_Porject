/*
 * Runs the whole project with one command: node start.mjs
 * Installs what is missing, then starts the four services, the gateway and the web app. Ctrl+C stops everything.
 * PostgreSQL must be running and every service needs its .env file (see README.md).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PARTS = ['identity-service', 'project-service', 'issue-service', 'notification-service', 'api-gateway', 'frontend'];

const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22)) {
  console.error(`Node.js 20.19+ or 22.12+ is needed; this is ${process.version}. Get the LTS version from https://nodejs.org`);
  process.exit(1);
}
const noEnv = PARTS.filter((p) => p !== 'frontend' && !existsSync(join(ROOT, p, '.env')));
if (noEnv.length) {
  console.error(`No .env file in: ${noEnv.join(', ')}. Copy .env.example to .env there and fill it in (README.md).`);
  process.exit(1);
}

// Installed for this package-lock.json already? (npm writes its own copy into node_modules)
const installed = (dir) => {
  const mark = join(dir, 'node_modules', '.package-lock.json');
  return existsSync(mark) && statSync(mark).mtimeMs >= statSync(join(dir, 'package-lock.json')).mtimeMs;
};
for (const part of PARTS) {
  const dir = join(ROOT, part);
  if (installed(dir)) continue;
  console.log(`Installing ${part} ...`);
  if (spawnSync('npm install --no-audit --no-fund', { cwd: dir, shell: true, stdio: 'inherit' }).status !== 0) process.exit(1);
}

let stopping = false;
const children = PARTS.map((part) => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, part, 'package.json'), 'utf8'));
  // Started without npm in between, so that stopping works the same on Windows.
  const args = part === 'frontend' ? ['node_modules/vite/bin/vite.js'] : scripts.start.split(' ').slice(1);
  const child = spawn(process.execPath, args, { cwd: join(ROOT, part), stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `[${part.replace('-service', '')}] `;
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      // Requests that went well are left out, so problems stay visible.
      for (const line of lines) if (line.trim() && !/"msg":"request".*"status":[23]/.test(line)) console.log(tag + line);
    });
  }
  child.on('exit', (code) => {
    if (stopping) return;
    console.error(`${tag}stopped (code ${code}). The reason is in the lines above. Stopping the rest.`);
    stop(1);
  });
  return child;
});

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  setTimeout(() => process.exit(code), 1500);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

setTimeout(() => {
  if (!stopping) console.log('\n>>> Taskify is running: open http://localhost:5173   (Ctrl+C stops it)\n');
}, 6000);
