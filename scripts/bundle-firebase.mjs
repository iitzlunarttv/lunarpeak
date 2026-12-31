import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'js', 'vendor');
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(__dirname, 'firebase-entry.js')],
  outfile: path.join(outDir, 'firebase-sdk.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
});

console.log('Bundled js/vendor/firebase-sdk.js');
