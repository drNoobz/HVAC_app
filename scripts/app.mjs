// `npm run app`: the planner as a production build on port 3100, 5–10 times quicker to use than `npm run dev`
// (React's development build checks every element it draws). Same address as the dev server, so the projects kept in
// this browser are all there. It builds into `.next-app`, apart from the dev server's `.next`, and puts back the two
// files Next.js rewrites for another build folder, so switching between the two leaves nothing changed.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 3100;
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const next = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url));
const env = { ...process.env, NEXT_DIST_DIR: '.next-app' };
const kept = ['next-env.d.ts', 'tsconfig.json'].map(name => {
  const path = fileURLToPath(new URL(`../${name}`, import.meta.url));
  return { path, text: readFileSync(path, 'utf8') };
});
// Written only when Next.js changed them, so their dates stay put.
const putBack = () => kept.forEach(file => readFileSync(file.path, 'utf8') !== file.text && writeFileSync(file.path, file.text));

/** Copied in by `npm run dev` and `npm run app` themselves, so not a change. */
const GENERATED = new Set([`${root}/public/step-reader`]);
/** Newest change, ms, among the files a build is made from. */
function newest(path) {
  if (!existsSync(path) || GENERATED.has(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return readdirSync(path).reduce((latest, name) => (name.startsWith('.') ? latest : Math.max(latest, newest(`${path}/${name}`))), stat.mtimeMs);
}
/** The last build, when nothing it was made from has changed since. `--rebuild` always builds. */
function upToDate() {
  const id = `${root}/.next-app/BUILD_ID`;
  if (process.argv.includes('--rebuild') || !existsSync(id)) return false;
  const sources = ['src', 'public', 'package.json', 'package-lock.json', 'next.config.ts'].map(name => newest(`${root}/${name}`));
  return Math.max(...sources) < statSync(id).mtimeMs;
}

/** Whether something answers on the port, on either loopback address. */
function inUse(host) {
  return new Promise(resolve => {
    const socket = net.connect({ port: PORT, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

function run(args) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
    child.on('exit', code => resolve(code ?? 1));
  });
}

if ((await inUse('127.0.0.1')) || (await inUse('::1'))) {
  console.error(`Port ${PORT} is in use, most likely by \`npm run dev\`. Stop it (Ctrl+C in its terminal), then run \`npm run app\` again.`);
  process.exit(1);
}

if (upToDate()) {
  console.log('Nothing has changed since the last build: starting it.');
} else {
  console.log('Building the planner (two or three minutes)...');
  if ((await run(['scripts/copy-step-reader.mjs'])) !== 0) process.exit(1);
  const built = await run([next, 'build']);
  putBack();
  if (built !== 0) process.exit(built);
}

console.log(`\nOpen http://localhost:${PORT}. Stop with Ctrl+C. A change to the code is built the next time it starts.\n`);
process.on('SIGINT', putBack);
const code = await run([next, 'start', '-p', String(PORT)]);
putBack();
process.exit(code);
