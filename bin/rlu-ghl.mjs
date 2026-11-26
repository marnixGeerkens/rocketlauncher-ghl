#!/usr/bin/env node
/**
 * rlu-ghl launcher. Imports the compiled CLI from dist/ and runs it.
 * Build first: `npm run build`.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const entry = join(here, '..', 'dist', 'cli', 'index.js');

if (!existsSync(entry)) {
  console.error('rlu-ghl: build output missing. Run `npm run build` first.');
  process.exit(1);
}

// Windows-safe ESM import: absolute paths must be file:// URLs.
const { run } = await import(pathToFileURL(entry).href);
run(process.argv).catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
