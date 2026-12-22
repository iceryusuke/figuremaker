// ============================================================================
// Static checks (no browser, about 1 second)
// ----------------------------------------------------------------------------
// Covers what `npm test` cannot. The unit tests load only part of src/, so a syntax error
// in a file without tests (src/ui/, src/app/ ...) would leave `npm test` fully green and
// only show up as a blank page in the browser. This script closes that gap.
//
// What it checks:
//   1. Syntax   - parses every .js in src/ and scripts/ the way Node does
//   2. Loading  - every <script> / <link> target in index.html exists
//   3. Orphans  - no .js in src/ is left out of index.html
//   4. Compat   - no JS / CSS / HTML feature that Chrome 88, the oldest supported build, lacks
//                 (rules in scripts/compat_rules.js; mark deliberate uses with chrome88-ok:)
//   5. i18n     - the en and ja dictionaries have the same keys (no stale text in one language)
//
// Usage: `npm run check` (runs this script, then the unit tests)
// No external dependencies, only Node built-in modules.
// ============================================================================

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { TARGET_VERSION, MARKER, kindOf, scanSource } = require('./compat_rules.js');

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

// Development-only files that index.html is not expected to load.
// (Same list as EXCLUDE in build_dist.mjs; keep the two in step.)
const NOT_LOADED_BY_INDEX = ['src/types.d.ts'];

// Skipped: generated files and dependencies.
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'fixtures']);

function listFiles(dir, extension) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...listFiles(full, extension));
    else if (full.endsWith(extension)) found.push(full);
  }
  return found;
}

// ---------------------------------------------------------------------------
// 1. Syntax
// ---------------------------------------------------------------------------
// Wrap the source the way Node wraps CommonJS modules, then parse it. This gives the same
// verdict as `node --check` without starting a process per file.
function checkSyntax(absolutePath) {
  const relativePath = relative(repoRoot, absolutePath);
  // A leading shebang does not parse; comment it out but keep the line so line numbers stay right
  const source = readFileSync(absolutePath, 'utf8').replace(/^#!.*/, '//');
  try {
    new vm.Script(`(function (exports, require, module, __filename, __dirname) {${source}\n});`, {
      filename: relativePath,
    });
  } catch (error) {
    // The first stack line is `file:line`; use it as the location
    const location = (error.stack || '').split('\n')[0].trim();
    problems.push(`syntax error  ${location || relativePath}\n            ${error.message}`);
  }
}

const scriptFiles = [
  ...listFiles(join(repoRoot, 'src'), '.js'),
  ...listFiles(join(repoRoot, 'scripts'), '.js'),
];
scriptFiles.forEach(checkSyntax);

// The .mjs files in scripts/ are ES modules and cannot use the wrapper above.
// There are only a few, so simply call `node --check` on each.
const moduleFiles = listFiles(join(repoRoot, 'scripts'), '.mjs');
for (const absolutePath of moduleFiles) {
  const relativePath = relative(repoRoot, absolutePath);
  const checked = spawnSync(process.execPath, ['--check', absolutePath], { encoding: 'utf8' });
  if (checked.status !== 0) {
    problems.push(`syntax error  ${relativePath}\n            ${(checked.stderr || '').trim().split('\n').pop()}`);
  }
}

// ---------------------------------------------------------------------------
// 2 / 3. index.html versus src/
// ---------------------------------------------------------------------------
const indexHtml = readFileSync(join(repoRoot, 'index.html'), 'utf8');
const referenced = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((target) => !/^(https?:|data:|#)/.test(target));

for (const target of referenced) {
  try {
    statSync(join(repoRoot, target));
  } catch {
    problems.push(`index.html loads a file that does not exist  ${target}`);
  }
}

const loaded = new Set(referenced);
for (const absolutePath of listFiles(join(repoRoot, 'src'), '.js')) {
  const relativePath = relative(repoRoot, absolutePath);
  if (loaded.has(relativePath) || NOT_LOADED_BY_INDEX.includes(relativePath)) continue;
  problems.push(
    `a file in src/ is not loaded by index.html  ${relativePath}\n` +
      `            if that is intended, add it to NOT_LOADED_BY_INDEX in scripts/check.mjs`
  );
}

// ---------------------------------------------------------------------------
// 4. Chrome 88 compatibility (runtime files only; scripts/ and tests/ run in Node)
// ---------------------------------------------------------------------------
const runtimeFiles = [
  join(repoRoot, 'index.html'),
  ...listFiles(join(repoRoot, 'src'), '.js'),
  ...listFiles(join(repoRoot, 'src'), '.css'),
];
let compatHits = 0;
for (const absolutePath of runtimeFiles) {
  const relativePath = relative(repoRoot, absolutePath);
  const kind = kindOf(relativePath);
  if (!kind) continue;
  for (const hit of scanSource(readFileSync(absolutePath, 'utf8'), kind)) {
    compatHits += 1;
    problems.push(
      `not available in Chrome ${TARGET_VERSION}  ${relativePath}:${hit.line}  ${hit.id} (since Chrome ${hit.since})\n` +
        `            ${hit.text}\n` +
        `            -> ${hit.note}. If the use is deliberate, add a "${MARKER} reason" comment to the same line`
    );
  }
}

// ---------------------------------------------------------------------------
// 5. The en / ja dictionaries have the same keys
// ---------------------------------------------------------------------------
const dictionaryPath = join(repoRoot, 'src/features/i18n/i18n_dictionaries.js');
const dictionaryWindow = {};
new vm.Script(readFileSync(dictionaryPath, 'utf8'), { filename: 'i18n_dictionaries.js' })
  .runInNewContext({ window: dictionaryWindow });
const flattenKeys = (object, prefix = '') =>
  Object.entries(object).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flattenKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`]
  );
const dictionaries = dictionaryWindow.I18nDictionaries || {};
const languages = Object.keys(dictionaries);
const keySets = Object.fromEntries(languages.map((language) => [language, new Set(flattenKeys(dictionaries[language]))]));
for (const language of languages) {
  for (const other of languages) {
    if (language === other) continue;
    const missing = [...keySets[other]].filter((key) => !keySets[language].has(key));
    if (missing.length) {
      problems.push(`i18n: keys missing from ${language} (present in ${other})  ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ' ...' : ''}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------
if (problems.length > 0) {
  console.error(`\nStatic checks FAILED (${problems.length})\n`);
  problems.forEach((problem) => console.error(`  ${problem}\n`));
  process.exit(1);
}

console.log(
  `Static checks PASSED - syntax of ${scriptFiles.length + moduleFiles.length} files / ${referenced.length} files loaded by index.html / ` +
    `Chrome ${TARGET_VERSION} compatibility of ${runtimeFiles.length} files / i18n ${languages.join(', ')}: ${keySets[languages[0]]?.size ?? 0} matching keys`
);
