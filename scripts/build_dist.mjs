// ============================================================================
// Build the distribution folder
// ----------------------------------------------------------------------------
// Copies `index.html` and `src/` to `dist/`, the smallest folder that runs when opened
// locally. There is no build step; this is a plain copy.
// The files at the repository root are the source of truth; `dist/` is disposable.
//
// Usage: run `npm run dist`, then open `dist/index.html` in a browser.
// No external dependencies, only Node built-in modules.
// ============================================================================

import { rm, mkdir, cp } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(repoRoot, 'dist');

// Runtime assets to ship: only what index.html refers to.
const ASSETS = ['index.html', 'src'];

// Development-only files that are never loaded at runtime. Left out of dist/.
const EXCLUDE = ['src/types.d.ts'].map((relativePath) => resolve(repoRoot, relativePath));

async function buildDist() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  for (const asset of ASSETS) {
    await cp(resolve(repoRoot, asset), resolve(distDir, asset), {
      recursive: true,
      filter: (source) => !EXCLUDE.includes(resolve(source)),
    });
  }

  console.log('Built dist/. Open dist/index.html in your browser.');
}

buildDist().catch((error) => {
  console.error('Failed to build dist/.', error);
  process.exitCode = 1;
});
