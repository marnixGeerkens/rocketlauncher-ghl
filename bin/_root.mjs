// Finds a compiled file (dist/...) next to this bin/ folder, or in the install made by install.sh /
// install.ps1. Needed when Claude Code copies only the git files (no dist/, no node_modules) into
// its plugin cache.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export function findBuilt(relPath) {
  const roots = [join(here, '..'), process.env.RLU_GHL_DIR];
  try {
    roots.push(readFileSync(join(homedir(), '.rlu-ghl', 'install-dir'), 'utf8').trim());
  } catch {
    /* no install-dir file */
  }
  roots.push(join(homedir(), 'rocketlauncher-mcp'));
  for (const root of roots) {
    if (root && existsSync(join(root, relPath))) return join(root, relPath);
  }
  return null;
}
