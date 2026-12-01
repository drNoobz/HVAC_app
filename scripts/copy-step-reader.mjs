// Puts the STEP reader (occt-import-js, LGPL-2.1, unchanged, with its licences) where the browser can load it. Runs before `dev` and `build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = new URL('../node_modules/occt-import-js/dist/', import.meta.url);
const to = new URL('../public/step-reader/', import.meta.url);
mkdirSync(fileURLToPath(to), { recursive: true });
for (const name of ['occt-import-js.js', 'occt-import-js.wasm', 'occt-import-js-worker.js', 'license.occt.txt', 'license.occt-import-js.txt']) copyFileSync(fileURLToPath(new URL(name, from)), fileURLToPath(new URL(name, to)));
