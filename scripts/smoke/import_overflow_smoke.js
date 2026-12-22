// ============================================================================
// Notice for files beyond the empty slots (run manually; not part of npm test)
// ----------------------------------------------------------------------------
// The default panel count is 1, so adding a second image after the first does nothing.
// It used to drop the file silently. This checks that pnotice reports how many were dropped, and that
// the wording differs by reason (not enough empty panels / replacing a single panel).
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/import_overflow_smoke.js
// Output:       scripts/smoke/out/import_overflow_results.json
//
// To run the same check on WebKit, set SMOKE_ENGINE=webkit.
// ============================================================================
const playwright = require('playwright');
const path = require('path');
const fs = require('fs');

const ENGINE = process.env.SMOKE_ENGINE || 'chromium';
const OUT = path.join(__dirname, 'out');
const PAGE = path.resolve(__dirname, '../../index.html');
const FX = path.join(__dirname, 'fixtures');
const A = path.join(FX, 'ct_dummy.png');
const B = path.join(FX, 'endo_dummy.jpg');
const C = path.join(FX, 'tilt_marker.png');

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await playwright[ENGINE].launch();
  const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto('file://' + PAGE);
  await page.waitForTimeout(400);

  const notice = () => page.locator('#pnotice').innerText();
  const filled = () => page.evaluate(() => document.querySelectorAll('.pitem:not(.empty)').length);
  const setCount = async (n) => {
    await page.locator('.cnt-btn', { hasText: new RegExp(`^${n}$`) }).first().click();
    await page.waitForTimeout(200);
  };
  const load = async (files) => {
    await page.setInputFiles('#fileInput', files);
    await page.waitForTimeout(500);
  };

  // --- 1. The default panel count is 1 ---------------------------------------
  const defaultCount = await page.locator('.cnt-btn.active').innerText();
  ok('default panel count is 1', defaultCount.trim() === '1', defaultCount);

  // --- 2. The first image goes in without a notice ---------------------------
  await load([A]);
  const afterFirst = await notice();
  ok('the first image goes in with no import warning',
    (await filled()) === 1 && !afterFirst.includes('空きパネル'),
    afterFirst.replace(/\n/g, ' / '));

  // --- 3. Adding one with 0 empty slots reports the dropped count (the bug) ---
  await load([B]);
  const afterOverflow = await notice();
  ok('the image added with 0 empty slots is reported in the notice',
    afterOverflow.includes('1 件は空きパネルがないため読み込みませんでした'),
    afterOverflow.replace(/\n/g, ' / '));
  ok('the dropped image does not enter a panel', (await filled()) === 1, `filled=${await filled()}`);

  // --- 3b. Raising the panel count, as advised, clears the notice -------------
  await setCount(2);
  const afterIncrease = await notice();
  ok('raising the panel count clears the "no empty panel" notice',
    !afterIncrease.includes('空きパネルがないため'),
    afterIncrease.replace(/\n/g, ' / '));

  // --- 3c. It also clears when removing a panel image frees a slot ------------
  await setCount(1);
  await page.waitForTimeout(200);
  await load([B]);
  const beforeDelete = await notice();
  ok('going back to 0 empty slots shows the notice again',
    beforeDelete.includes('空きパネルがないため'),
    beforeDelete.replace(/\n/g, ' / '));
  // ✕ is only clickable while the row is hovered (pointer-events). In Chrome Headless Shell 153 hover
  // applies on the next frame, so click hit-testing landed on the row and failed. Hover, wait a frame first
  await page.locator('.pitem:not(.empty)').first().hover();
  await page.waitForTimeout(150);
  await page.locator('.pitem:not(.empty) .pdel').first().click();
  await page.waitForTimeout(300);
  const afterDelete = await notice();
  ok('freeing a slot by removing an image also clears the notice',
    !afterDelete.includes('空きパネルがないため'),
    afterDelete.replace(/\n/g, ' / '));

  // --- 4. When only some fit, only the overflow is reported -------------------
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await setCount(2);
  await load([A, B, C, A]);
  const afterPartial = await notice();
  ok('2 of 4 images go in and the other 2 are reported',
    (await filled()) === 2 && afterPartial.includes('2 件は空きパネルがないため読み込みませんでした'),
    `filled=${await filled()} / ${afterPartial.replace(/\n/g, ' / ')}`);

  // --- 5. No notice when everything fits -------------------------------------
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await setCount(4);
  await load([A, B]);
  const afterFit = await notice();
  ok('no import warning when everything fits',
    !afterFit.includes('読み込みませんでした'),
    afterFit.replace(/\n/g, ' / '));

  // --- 6. Replacing a single panel uses different wording ---------------------
  // Double-clicking the selected panel = replace. The target is one panel, so the rest do not go in.
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await setCount(4);
  await load([A]);
  const canvas = page.locator('.pov[data-panel-index="0"] canvas');
  await canvas.click();
  await page.waitForTimeout(200);
  await canvas.dblclick();
  await page.waitForTimeout(200);
  await load([B, C, A]);
  const afterReplace = await notice();
  ok('replacing one panel takes only 1 image and reports the other 2',
    (await filled()) === 1 && afterReplace.includes('2 件は読み込みませんでした'),
    `filled=${await filled()} / ${afterReplace.replace(/\n/g, ' / ')}`);
  ok('replacing one panel does not suggest raising the panel count',
    !afterReplace.includes('空きパネルがないため'),
    afterReplace.replace(/\n/g, ' / '));

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'import_overflow_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
