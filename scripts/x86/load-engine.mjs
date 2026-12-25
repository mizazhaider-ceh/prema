// Bundles the TypeScript engine (src/engine/x86) to a temporary ES module and loads it.
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function loadEngine() {
  const out = path.join(os.tmpdir(), `mihx01-x86-engine-${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(root, 'src/engine/x86/index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2020',
    outfile: out,
    logLevel: 'error',
  });
  return import(pathToFileURL(out).href);
}
