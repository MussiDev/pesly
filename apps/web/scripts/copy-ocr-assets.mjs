// Copies the text recognition engine and its Spanish data from node_modules to `public/ocr`, so
// they are served from the app's own origin. The folder is generated and not committed.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`));
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ocr');

const engine = packageDir('tesseract.js');
const core = packageDir('tesseract.js-core');
const spanish = packageDir('@tesseract.js-data/spa');

const files = [
  [join(engine, 'dist', 'worker.min.js'), 'worker.min.js'],
  [join(engine, 'dist', 'worker.min.js.LICENSE.txt'), 'worker.min.js.LICENSE.txt'],
  [join(engine, 'LICENSE.md'), 'tesseract.js.LICENSE.md'],
  [join(core, 'LICENSE'), 'core/LICENSE'],
  // One per processor capability; the worker picks one and downloads only that one.
  ...['relaxedsimd-lstm', 'simd-lstm', 'lstm'].map((kind) => [
    join(core, `tesseract-core-${kind}.wasm.js`),
    `core/tesseract-core-${kind}.wasm.js`,
  ]),
  [join(spanish, '4.0.0_best_int', 'spa.traineddata.gz'), 'lang/spa.traineddata.gz'],
];

rmSync(target, { recursive: true, force: true });
for (const [from, to] of files) {
  mkdirSync(dirname(join(target, to)), { recursive: true });
  copyFileSync(from, join(target, to));
}
