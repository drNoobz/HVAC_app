// Writes the STEP (.stp) file of every built-in item to public/models, then reads each back with the same reader the
// app uses and checks it against the item's size. Run `npm run models` after changing src/domain/unitModels.ts, the
// catalogue's sizes or the light finishes in src/components/sceneLook.ts.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(import.meta.dirname ?? new URL('.', import.meta.url).pathname, '..');
// Inside node_modules, so the compiled files find react.
const out = mkdtempSync(join(root, 'node_modules/.hvac-models-'));
const target = join(root, 'public/models');

try {
  // Types are checked by `npm run typecheck`; here only the JavaScript is wanted.
  try {
    execFileSync(join(root, 'node_modules/.bin/tsc'), ['src/components/modelFile.ts', '--outDir', out, '--rootDir', 'src', '--module', 'commonjs', '--target', 'es2020', '--moduleResolution', 'node', '--skipLibCheck', '--esModuleInterop', '--resolveJsonModule'], { cwd: root, stdio: 'ignore' });
  } catch {
    // It complains about the '@/' type imports of files it does not need.
  }
  const { lookStep } = require(join(out, 'components/modelFile.js'));
  const { equipmentSizeM, listProducts } = require(join(out, 'domain/catalog.js'));
  const { DUCT_CATALOG } = require(join(out, 'domain/ductCatalog.js'));
  const { ductLook, equipmentLook } = require(join(out, 'domain/itemLooks.js'));
  const occt = await require(join(root, 'node_modules/occt-import-js'))();

  mkdirSync(target, { recursive: true });
  const wanted = [
    ...listProducts().map(product => ({ id: product.id, name: product.name, look: equipmentLook({ catalogId: product.id }), size: equipmentSizeM(product) })),
    ...DUCT_CATALOG.map(product => ({ id: product.id, name: product.name, look: ductLook(product), size: null })),
  ];
  let bad = 0;
  for (const { id, name, look, size } of wanted) {
    const text = lookStep(name, look);
    writeFileSync(join(target, `${id}.stp`), text);
    const read = occt.ReadStepFile(new TextEncoder().encode(text), { linearUnit: 'meter' });
    const solids = look.parts.reduce((sum, part) => sum + part.model.parts.length, 0);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const mesh of read.meshes ?? []) mesh.attributes.position.array.forEach((value, i) => ((lo[i % 3] = Math.min(lo[i % 3], value)), (hi[i % 3] = Math.max(hi[i % 3], value))));
    const box = hi.map((value, i) => value - lo[i]);
    const tooBig = size && [size.lengthM, size.widthM, size.heightM].some((side, i) => box[i] > side + 0.03);
    const wrong = !read.success || read.meshes.length !== solids || tooBig;
    if (wrong) bad += 1;
    console.log(`${wrong ? 'WRONG' : 'ok   '} ${id}: ${read.meshes?.length ?? 0} of ${solids} solids, ${box.map(side => side.toFixed(3)).join(' × ')} m, ${Math.round(text.length / 1024)} kB`);
  }
  // Files of items that are gone.
  const names = new Set(wanted.map(item => `${item.id}.stp`));
  for (const file of readdirSync(target)) if (!names.has(file)) rmSync(join(target, file));
  console.log(`${wanted.length} files in public/models, ${bad} wrong.`);
  process.exitCode = bad > 0 ? 1 : 0;
} finally {
  rmSync(out, { recursive: true, force: true });
}
