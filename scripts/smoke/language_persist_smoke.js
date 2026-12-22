// ============================================================================
// The UI language choice survives reopening the browser (included in npm run smoke)
// ----------------------------------------------------------------------------
// The app used to start in English again after a restart: the chosen language lived only in
// sessionStorage and was lost when the tab closed. In a browser whose language is English,
// choose JA, reopen in a new tab, and check that it is still JA.
//
// Using a new tab is the point. Reloading the same tab keeps sessionStorage,
// so it would pass even before the fix.
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/language_persist_smoke.js
// Output:       scripts/smoke/out/language_persist_results.json
// ============================================================================
const playwright = require('playwright');
const path = require('path');
const fs = require('fs');

const ENGINE = process.env.SMOKE_ENGINE || 'chromium';
const OUT = path.join(__dirname, 'out');
const PAGE = path.resolve(__dirname, '../../index.html');
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await playwright[ENGINE].launch();
  // Keep the browser language English: auto-detection gives EN, so only the effect of choosing JA is observed
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 960 } });
  const errors = [];
  const watch = (page) => {
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  };
  const lang = (page) => page.evaluate(() => document.documentElement.lang);
  const addButtonText = (page) => page.locator('#addBtn').textContent();

  // --- 1. Starts in EN in an English environment ------------------------------
  const first = await context.newPage();
  watch(first);
  await first.goto('file://' + PAGE);
  await first.waitForTimeout(300);
  ok('starts in EN when the browser language is English', await lang(first) === 'en', await lang(first));

  // --- 2. Choose JA ----------------------------------------------------------
  await first.locator('#langJaBtn').click();
  await first.waitForTimeout(200);
  const jaText = await addButtonText(first);
  ok('pressing JA switches to Japanese', await lang(first) === 'ja' && /画像/.test(jaText), `${await lang(first)} / ${jaText}`);

  // --- 3. Close the tab and reopen in a new one ------------------------------
  await first.close();
  const second = await context.newPage();
  watch(second);
  await second.goto('file://' + PAGE);
  await second.waitForTimeout(300);
  ok('after closing and reopening the tab it still starts in the chosen JA',
    await lang(second) === 'ja' && await addButtonText(second) === jaText,
    `${await lang(second)} / ${await addButtonText(second)}`);

  // --- 4. Switching back to EN persists too ----------------------------------
  await second.locator('#langEnBtn').click();
  await second.waitForTimeout(200);
  await second.close();
  const third = await context.newPage();
  watch(third);
  await third.goto('file://' + PAGE);
  await third.waitForTimeout(300);
  ok('after switching back to EN, reopening starts in EN', await lang(third) === 'en', await lang(third));

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'language_persist_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})();
