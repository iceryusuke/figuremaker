// ============================================================================
// Smoke test for per-panel reset (↺ in the left sidebar). Run manually; not part of npm test.
// ----------------------------------------------------------------------------
// Changes zoom, position, tilt and color mode on 2 panels, resets only one, and checks that
// the other is unaffected (i.e. panels are independent).
// Also checks that annotations are kept and that Undo brings the changes back.
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/panel_reset_smoke.js
// Output:       scripts/smoke/out/panel_reset_results.json
//
// Set SMOKE_ENGINE=webkit to run the same checks in WebKit.
// ============================================================================
const playwright = require('playwright');
const path = require('path');
const fs = require('fs');

const ENGINE = process.env.SMOKE_ENGINE || 'chromium';
const OUT = path.join(__dirname, 'out');
const PAGE = path.resolve(__dirname, '../../index.html');
const FX = path.join(__dirname, 'fixtures');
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

  // Control bars stay in the DOM even for unselected panels, so read the state from them.
  const readPanel = (index) => page.evaluate((i) => {
    const overlay = document.querySelector(`.pov[data-panel-index="${i}"]`);
    const item = document.querySelectorAll('.pitem')[i];
    return {
      zoom: overlay?.querySelector('.pcslider-zoom')?.value ?? null,
      zoomLabel: overlay?.querySelector('.pclbl-zoom')?.textContent ?? null,
      rotation: overlay?.querySelector('.pcslider-rot')?.value ?? null,
      rotationLabel: overlay?.querySelector('.pclbl-rot')?.textContent ?? null,
      mode: item?.querySelector('.pmode-opt.active')?.dataset.mode ?? null,
      annotations: overlay?.querySelectorAll('.parrow').length ?? 0,
    };
  }, index);

  // Grab a spot that overlaps neither the right (zoom) nor bottom (tilt) bar.
  // Avoid the center, where the default annotation sits.
  const selectPanel = async (index) => {
    const canvas = page.locator(`.pov[data-panel-index="${index}"] canvas`);
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width * 0.28, y: box.height * 0.72 } });
    await page.waitForTimeout(200);
  };

  // Change zoom, tilt, position and color mode through the real buttons / drag operations.
  const disturbPanel = async (index, { zoomClicks, rotClicks }) => {
    await selectPanel(index);
    const bar = `.pov[data-panel-index="${index}"]`;
    for (let i = 0; i < zoomClicks; i += 1) await page.locator(`${bar} .pctrl-zoom .pcbtn[data-a="in"]`).click();
    for (let i = 0; i < rotClicks; i += 1) await page.locator(`${bar} .pctrl-rot .pcbtn[data-a="cw"]`).click();
    const box = await page.locator(`${bar} canvas`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4, { steps: 8 });
    await page.mouse.up();
    await page.locator('.pitem').nth(index).locator('.pmode-opt[data-mode="gray"]').click();
    await page.waitForTimeout(200);
  };

  // --- 1. Load 2 images ----------------------------------------------------
  await page.locator('.cnt-btn').nth(1).click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png'), path.join(FX, 'ct_dummy.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.waitForTimeout(250);
  ok('2 panels are loaded', await page.locator('.pitem:not(.empty)').count() === 2);
  ok('each panel row has one reset button', await page.locator('.pitem .prst').count() === 2);

  // --- 2. Modify both from their as-imported state -------------------------
  await disturbPanel(0, { zoomClicks: 3, rotClicks: 4 });
  await selectPanel(0);
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  await disturbPanel(1, { zoomClicks: 2, rotClicks: 2 });

  const before0 = await readPanel(0);
  const before1 = await readPanel(1);
  ok('before reset both panels are modified (panel 1 has 1 annotation)',
    before0.zoom !== '1' && before0.rotation !== '0' && before0.mode === 'gray'
    && before1.zoom !== '1' && before1.rotation !== '0' && before1.mode === 'gray'
    && before0.annotations === 1,
    `${JSON.stringify(before0)} / ${JSON.stringify(before1)}`);

  // --- 3. Reset only panel 1 ------------------------------------------------
  // ↺ is clickable only while the row is hovered (pointer-events). In Chrome Headless Shell 153 hover
  // applies on the next frame, so the row took the click hit test and it failed. Hover first, wait a frame
  await page.locator('.pitem').nth(0).hover();
  await page.waitForTimeout(150);
  await page.locator('.pitem').nth(0).locator('.prst').click();
  await page.waitForTimeout(300);
  const after0 = await readPanel(0);
  const after1 = await readPanel(1);

  ok('panel 1 returns to its as-imported view',
    after0.zoom === '1' && after0.zoomLabel === '100%' && after0.rotation === '0' && after0.mode === 'color',
    JSON.stringify(after0));
  ok('the annotation on panel 1 is kept', after0.annotations === 1, `arrows=${after0.annotations}`);
  ok('panel 2 is unaffected',
    after1.zoom === before1.zoom && after1.rotation === before1.rotation && after1.mode === before1.mode,
    `${JSON.stringify(before1)} -> ${JSON.stringify(after1)}`);

  // --- 4. Reset can be undone (Undo) ---------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  const undone0 = await readPanel(0);
  ok('Undo restores the pre-reset state',
    undone0.zoom === before0.zoom && undone0.rotation === before0.rotation && undone0.mode === 'gray',
    `${JSON.stringify(before0)} -> ${JSON.stringify(undone0)}`);

  // --- 5. Pressing reset on an already reset panel breaks nothing ----------
  // ↺ is clickable only while the row is hovered (pointer-events). In Chrome Headless Shell 153 hover
  // applies on the next frame, so the row took the click hit test and it failed. Hover first, wait a frame
  await page.locator('.pitem').nth(0).hover();
  await page.waitForTimeout(150);
  await page.locator('.pitem').nth(0).locator('.prst').click();
  await page.waitForTimeout(250);
  // ↺ is clickable only while the row is hovered (pointer-events). In Chrome Headless Shell 153 hover
  // applies on the next frame, so the row took the click hit test and it failed. Hover first, wait a frame
  await page.locator('.pitem').nth(0).hover();
  await page.waitForTimeout(150);
  await page.locator('.pitem').nth(0).locator('.prst').click();
  await page.waitForTimeout(250);
  const twice0 = await readPanel(0);
  ok('pressing reset again on a reset panel changes nothing',
    twice0.zoom === '1' && twice0.rotation === '0' && twice0.mode === 'color' && twice0.annotations === 1,
    JSON.stringify(twice0));

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'panel_reset_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
