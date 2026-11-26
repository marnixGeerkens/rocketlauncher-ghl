#!/usr/bin/env node
/**
 * rlu-ghl launcher. Imports the compiled CLI from dist/ and runs it.
 * Build first: `npm run build` (the installer does this for you).
 */
import { pathToFileURL } from 'node:url';
import { findBuilt } from './_root.mjs';

const entry = findBuilt('dist/cli/index.js');

if (!entry) {
  console.error('rlu-ghl: build output missing. Run the installer (bash install.sh) or `npm ci && npm run build`.');
  process.exit(1);
}

// Windows-safe ESM import: absolute paths must be file:// URLs.
const { run } = await import(pathToFileURL(entry).href);
run(process.argv).catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
