/** `npm test`: compiles tests/*.test.ts with the code they use, and runs them. */
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'node_modules/.cache/tests');
const run = args => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' }).status ?? 1;

rmSync(out, { recursive: true, force: true });
const compiled = run([join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tests']);
if (compiled !== 0) process.exit(compiled);
const files = readdirSync(join(out, 'tests')).filter(name => name.endsWith('.test.js'));
process.exit(run(['--test', ...files.map(name => join(out, 'tests', name))]));
