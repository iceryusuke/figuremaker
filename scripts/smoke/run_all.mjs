// ============================================================================
// Run all real-browser checks (`npm run smoke`)
// ----------------------------------------------------------------------------
// Each script in scripts/smoke/ also runs on its own, but working out which one to run,
// with which engine and whether the fixtures exist is tedious enough that nobody would.
// This runs everything that can be automated (SUITES below) and summarises the results.
//
// Known failures are listed by name in known_failures.json. The exit code is 1 only when
// something that is not listed fails, i.e. it stops only on a regression.
//
// Setup (once): npx playwright install chromium
// Usage:
//   npm run smoke                      - Chromium (the main check during development)
//   SMOKE_ENGINE=webkit npm run smoke  - WebKit (Safari's engine, before a release)
//
// Two scripts are left out because they open a window; run them by hand:
//   webkit_smoke.js             - walks through dist/ as a user would, before a release
//   chromium_clipboard_probe.js - clipboard copy in an installed Google Chrome
// ============================================================================

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const smokeDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(smokeDir, '../..');
const engine = process.env.SMOKE_ENGINE || 'chromium';

// Each script writes its results to a different JSON file, so keep a table.
const SUITES = [
  { script: 'import_overflow_smoke.js', results: () => 'import_overflow_results.json' },
  { script: 'panel_reset_smoke.js', results: () => 'panel_reset_results.json' },
  { script: 'panel_sync_smoke.js', results: () => 'panel_sync_results.json' },
  { script: 'panel_reorder_smoke.js', results: () => 'panel_reorder_results.json' },
  { script: 'rotation_smoke.js', results: () => `rotation_results_${engine}.json` },
  { script: 'flow_regression_smoke.js', results: () => 'flow_regression_results.json' },
  { script: 'annotation_transfer_smoke.js', results: () => 'annotation_transfer_results.json' },
  { script: 'annotation_symbols_smoke.js', results: () => 'annotation_symbols_results.json' },
  { script: 'language_persist_smoke.js', results: () => 'language_persist_results.json' },
  { script: 'export_fidelity_smoke.js', results: () => 'export_fidelity_results.json' },
];

const known = JSON.parse(readFileSync(join(smokeDir, 'known_failures.json'), 'utf8'));
const knownNames = (script) => new Set((known[script] || []).map((entry) => entry.name));

// ---------------------------------------------------------------------------
// Generate the fixtures (synthetic images) if they are missing
// ---------------------------------------------------------------------------
const fixturesDir = join(smokeDir, 'fixtures');
if (!existsSync(fixturesDir) || readdirSync(fixturesDir).length === 0) {
  console.log('No fixtures yet; generating them (uv run make_fixtures.py)...');
  const built = spawnSync('uv', ['run', join(smokeDir, 'make_fixtures.py'), fixturesDir], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (built.status !== 0) {
    console.error('\nFailed to generate the fixtures. Check that uv is installed (https://docs.astral.sh/uv/).');
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Run the scripts one by one
// ---------------------------------------------------------------------------
const summary = [];
let regressions = 0;
let fixed = 0;

for (const suite of SUITES) {
  console.log(`\n──────── ${suite.script} (${engine}) ────────`);
  const startedAt = Date.now();
  const run = spawnSync(process.execPath, [join(smokeDir, suite.script)], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, SMOKE_ENGINE: engine },
  });

  // Read the result JSON rather than the exit code, to tell known failures from new ones.
  // Make sure this run wrote it, though: without an installed browser the script dies at
  // startup, and a JSON left over from an earlier run would be read as "no regressions".
  const resultsPath = join(smokeDir, 'out', suite.results());
  if (!existsSync(resultsPath) || statSync(resultsPath).mtimeMs < startedAt) {
    summary.push({ script: suite.script, crashed: true, exitCode: run.status });
    regressions += 1;
    continue;
  }

  const { results } = JSON.parse(readFileSync(resultsPath, 'utf8'));
  const allowed = knownNames(suite.script);
  const failed = results.filter((result) => !result.pass);
  const newFailures = failed.filter((result) => !allowed.has(result.name));
  const nowPassing = [...allowed].filter((name) =>
    results.some((result) => result.name === name && result.pass)
  );

  regressions += newFailures.length;
  fixed += nowPassing.length;
  summary.push({
    script: suite.script,
    passed: results.filter((result) => result.pass).length,
    total: results.length,
    knownFailures: failed.length - newFailures.length,
    newFailures,
    nowPassing,
  });
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\n════════ smoke summary (${engine}) ════════`);
for (const entry of summary) {
  if (entry.crashed) {
    console.log(`  ✗ ${entry.script} — this run wrote no result JSON (the script probably crashed; exit code ${entry.exitCode}. If no browser is installed: npx playwright install chromium)`);
    continue;
  }
  const known = entry.knownFailures > 0 ? ` / ${entry.knownFailures} known failure(s)` : '';
  const mark = entry.newFailures.length > 0 ? '✗' : '✓';
  console.log(`  ${mark} ${entry.script}  ${entry.passed}/${entry.total} pass${known}`);
  entry.newFailures.forEach((failure) => console.log(`      new failure: ${failure.name} — ${failure.detail || ''}`));
  entry.nowPassing.forEach((name) => console.log(`      known failure now passes: ${name}`));
}

if (fixed > 0) {
  console.log('\nSome known failures now pass. Remove them from scripts/smoke/known_failures.json.');
}

// Record of the last run, so that other tooling can tell whether the smoke checks
// were run after the latest UI change.
const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
writeFileSync(
  join(smokeDir, 'out', 'last_run.json'),
  JSON.stringify(
    {
      finishedAt: new Date().toISOString(),
      engine,
      head: head.status === 0 ? head.stdout.trim() : null,
      regressions,
      fixed,
      suites: summary.map((entry) => ({ script: entry.script, passed: entry.passed ?? 0, total: entry.total ?? 0, crashed: !!entry.crashed })),
    },
    null,
    2
  )
);

if (regressions > 0) {
  console.error(`\nRegressions found: ${regressions} new failure(s).`);
  process.exit(1);
}

console.log('\nNo regressions.');
