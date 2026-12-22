// ============================================================================
// Regressions for bugs found in the load -> layout -> annotate -> export flow
// ----------------------------------------------------------------------------
// Each one only appears with a combination of operations, so the per-feature smoke tests did not catch them.
//   1. Undo after enlarging the stage puts panels back at a different position
//   2. Clicking blank space after Undo loses Redo
//   3. Undo after changing the layout loses Redo on the spot
//   4. Click-selecting an annotation of another kind leaves the previous kind chip active
//   5. After cancelling the replace dialog, an image picked from an empty row overwrites another panel
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/flow_regression_smoke.js
// Output:       scripts/smoke/out/flow_regression_results.json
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
  await page.waitForTimeout(300);

  // Turn the panel's appearance into a number. The hash changes if the position shifts.
  const canvasHash = (index) => page.evaluate((i) => {
    const c = document.querySelector(`.pov[data-panel-index="${i}"] canvas`);
    if (!c) return null;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let k = 0; k < d.length; k += 4) h = (h * 31 + d[k] + d[k + 1] * 3 + d[k + 2] * 7) | 0;
    return `${c.width}x${c.height}:${h}`;
  }, index);
  const canRedo = () => page.evaluate(() => !document.getElementById('redoBtn').disabled);
  const activeTypeChip = () => page.evaluate(() => document.querySelector('#annotationTypePicker .choice-chip.active')?.dataset.value);
  // Press away from the right (zoom) and bottom (tilt) bars and the annotation in the middle.
  const clickPanel = async (i) => {
    const canvas = page.locator(`.pov[data-panel-index="${i}"] canvas`);
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width * 0.2, y: box.height * 0.8 } });
    await page.waitForTimeout(150);
  };
  const dragPanel = async (i, dx, dy) => {
    const box = await page.locator(`.pov[data-panel-index="${i}"] canvas`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.25 + dx, box.y + box.height * 0.3 + dy, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(350);
  };
  const setStageZoom = async (percent) => {
    await page.evaluate((value) => {
      const slider = document.getElementById('stageZoom');
      slider.value = String(value);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    }, percent);
    await page.waitForTimeout(250);
  };
  // Click blank workspace (outside the figure)
  const clickBlank = async () => {
    const area = await page.locator('#canvasArea').boundingBox();
    await page.mouse.click(area.x + area.width - 12, area.y + 12);
    await page.waitForTimeout(400);
  };
  const undo = async () => { await page.locator('#undoBtn').click(); await page.waitForTimeout(350); };

  // --- Setup: load 2 images --------------------------------------------------
  await page.locator('.cnt-btn').nth(1).click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png'), path.join(FX, 'ct_dummy.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  ok('2 panels are loaded', await page.locator('.pitem:not(.empty)').count() === 2);

  // --- 1. Undo across a stage enlargement ------------------------------------
  await clickPanel(0);
  await dragPanel(0, 40, 30);
  await setStageZoom(200);
  const zoomedLook = await canvasHash(0);
  await clickPanel(0);
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(300);
  await undo();
  ok('after enlarging the stage, adding an annotation and Undo keeps panel positions as enlarged',
    (await canvasHash(0)) === zoomedLook);

  // --- 2. Blank click after Undo ---------------------------------------------
  ok('Redo is available right after Undo', await canRedo());
  await clickBlank();
  ok('Redo survives a blank click after Undo', await canRedo());
  await setStageZoom(100);

  // --- 3. Undo across a layout change ----------------------------------------
  await clickPanel(0);
  await dragPanel(0, 25, 10);
  await page.locator('.lay-btn').nth(1).click();
  await page.waitForTimeout(300);
  await undo();
  const redoRightAfter = await canRedo();
  await clickBlank();
  const redoAfterClick = await canRedo();
  ok('Redo survives layout change -> Undo -> blank click', redoRightAfter && redoAfterClick,
    `right after=${redoRightAfter} after click=${redoAfterClick}`);

  // --- 4. Click-select an annotation of another kind --------------------------
  await clickPanel(1);
  await page.locator('#annotationTypePicker .choice-chip[data-value="arrowhead"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  // Move the first one to the lower right so it does not overlap the second
  const head = page.locator('.pov[data-panel-index="1"] .parrow').first();
  const headBox = await head.boundingBox();
  await page.mouse.move(headBox.x + headBox.width / 2, headBox.y + headBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(headBox.x + headBox.width / 2 + 110, headBox.y + headBox.height / 2 + 110, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await clickBlank();
  await clickPanel(1);
  await page.locator('#annotationTypePicker .choice-chip[data-value="arrow"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  ok('there are 2 annotations (arrowhead and arrow)', await page.locator('.pov[data-panel-index="1"] .parrow').count() === 2);
  const chipBefore = await activeTypeChip();
  const headEl = page.locator('.pov[data-panel-index="1"] .parrow:not(.type-arrow)').first();
  const hb = await headEl.boundingBox();
  await page.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.waitForTimeout(250);
  const chipAfter = await activeTypeChip();
  const selectAfter = await page.evaluate(() => document.getElementById('annotationType').value);
  ok('click-selecting the arrowhead switches the kind chip to arrowhead', chipAfter === 'arrowhead' && selectAfter === 'arrowhead',
    `chip: ${chipBefore} -> ${chipAfter}, select=${selectAfter}`);

  // --- 5. Empty row after cancelling replace ----------------------------------
  await page.locator('.cnt-btn').nth(2).click();
  await page.waitForTimeout(200);
  await clickPanel(0);
  const box0 = await page.locator('.pov[data-panel-index="0"] canvas').boundingBox();
  // Double-clicking a selected panel = replace dialog. Here it is treated as closed without choosing
  await page.mouse.dblclick(box0.x + box0.width * 0.2, box0.y + box0.height * 0.8);
  await page.waitForTimeout(300);
  await page.locator('.pitem').nth(2).click();
  await page.waitForTimeout(150);
  await page.locator('.pitem').nth(2).click();
  await page.waitForTimeout(300);
  await page.setInputFiles('#fileInput', [path.join(FX, 'endo_dummy.jpg')]);
  await page.waitForTimeout(400);
  const names = await page.evaluate(() => window.FigureMakerDebug.getStateSummary().panels.map((p) => p.name));
  ok('after cancelling replace, an image picked from an empty row goes into that row',
    names[0] === 'tilt_marker.png' && names[2] === 'endo_dummy.jpg', JSON.stringify(names));

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'flow_regression_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
