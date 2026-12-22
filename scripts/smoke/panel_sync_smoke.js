// ============================================================================
// Smoke test for panel sync (the ⇄ Sync button in the header). Run manually; not part of npm test.
// ----------------------------------------------------------------------------
// Places the same image twice and checks that with sync on, zooming, tilting or dragging one panel
// makes the other look the same (preview canvas pixels match).
// Also checks that with sync off nothing is affected, that turning it on aligns to the selected panel,
// that annotations follow on the mirrored side too, and that one Undo reverts both.
// In a layout with unequal cells (3L), only the 1-cell panels sync with each other; the tall panel
// neither drives nor follows.
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/panel_sync_smoke.js
// Output:       scripts/smoke/out/panel_sync_results.json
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

  const readPanel = (index) => page.evaluate((i) => {
    const overlay = document.querySelector(`.pov[data-panel-index="${i}"]`);
    const arrow = overlay?.querySelector('.parrow');
    const box = arrow?.getBoundingClientRect();
    return {
      zoom: overlay?.querySelector('.pcslider-zoom')?.value ?? null,
      rotation: overlay?.querySelector('.pcslider-rot')?.value ?? null,
      // Cells in the 2-panel layout are the same size, so same image + same transform gives identical pixels
      pixels: overlay?.querySelector('canvas')?.toDataURL() ?? null,
      arrowAt: box ? `${Math.round(box.x)},${Math.round(box.y)}` : null,
    };
  }, index);
  const same = (a, b) => a.zoom === b.zoom && a.rotation === b.rotation && a.pixels === b.pixels;

  // Select by clicking a spot clear of the right (zoom) and bottom (tilt) bars and the central annotation
  const selectPanel = async (index) => {
    const canvas = page.locator(`.pov[data-panel-index="${index}"] canvas`);
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width * 0.28, y: box.height * 0.72 } });
    await page.waitForTimeout(150);
  };
  const dragPanel = async (index, dx, dy) => {
    const box = await page.locator(`.pov[data-panel-index="${index}"] canvas`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.25 + dx, box.y + box.height * 0.3 + dy, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
  };
  const bar = (index) => `.pov[data-panel-index="${index}"]`;

  // --- 1. Load the same image twice -----------------------------------------
  await page.locator('.cnt-btn').nth(1).click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png'), path.join(FX, 'tilt_marker.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.waitForTimeout(250);
  ok('the same image is loaded twice and both look identical at first', same(await readPanel(0), await readPanel(1)));
  ok('the sync button is off initially', (await page.locator('#syncBtn').getAttribute('aria-pressed')) === 'false');

  // --- 2. When off, other panels are not affected --------------------------
  await selectPanel(0);
  await page.locator(`${bar(0)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.locator(`${bar(0)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.waitForTimeout(150);
  const off0 = await readPanel(0);
  const off1 = await readPanel(1);
  ok('with sync off, zooming panel 1 leaves panel 2 unchanged', off0.zoom !== '1' && off1.zoom === '1' && !same(off0, off1),
    `zoom panel1=${off0.zoom} panel2=${off1.zoom}`);

  // --- 3. Turning it on aligns to the selected panel -------------------------
  await page.locator('#syncBtn').click();
  await page.waitForTimeout(250);
  ok('the button shows the on state', (await page.locator('#syncBtn').getAttribute('aria-pressed')) === 'true');
  const on0 = await readPanel(0);
  const on1 = await readPanel(1);
  ok('turning it on immediately aligns panel 2 to the selected panel 1', on0.zoom === off0.zoom && same(on0, on1),
    `zoom panel1=${on0.zoom} panel2=${on1.zoom}`);

  await page.locator('#undoBtn').click();
  await page.waitForTimeout(250);
  const undoAlign1 = await readPanel(1);
  ok('one Undo reverts the alignment (only panel 2 returns to its value)', undoAlign1.zoom === '1', `zoom panel2=${undoAlign1.zoom}`);
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(250);

  // --- 4. Tilting and dragging with sync on gives panel 2 the same view ----
  // Put an annotation on panel 2 to check that it follows the image on the mirrored side too
  await selectPanel(1);
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  await selectPanel(0);
  const beforeMove1 = await readPanel(1);

  await page.locator(`${bar(0)} .pctrl-rot .pcbtn[data-a="cw"]`).click();
  await page.locator(`${bar(0)} .pctrl-rot .pcbtn[data-a="cw"]`).click();
  await page.waitForTimeout(150);
  const rot0 = await readPanel(0);
  const rot1 = await readPanel(1);
  ok('the tilt button also tilts panel 2 to match', rot0.rotation !== '0' && rot0.rotation === rot1.rotation,
    `rot panel1=${rot0.rotation} panel2=${rot1.rotation}`);

  await dragPanel(0, 40, 24);
  const drag0 = await readPanel(0);
  const drag1 = await readPanel(1);
  ok('dragging also aligns the position of panel 2 (canvas pixels match)', drag0.pixels !== rot0.pixels && drag0.pixels === drag1.pixels);
  ok('the annotation on the mirrored side stays and moves with the image', drag1.arrowAt !== null && drag1.arrowAt !== beforeMove1.arrowAt,
    `${beforeMove1.arrowAt} -> ${drag1.arrowAt}`);

  // Moving the zoom slider with the mouse also syncs (input event path)
  const zoomSlider = page.locator(`${bar(0)} .pcslider-zoom`);
  await zoomSlider.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(400);
  const sl0 = await readPanel(0);
  const sl1 = await readPanel(1);
  ok('moving the zoom slider also aligns panel 2', sl0.zoom !== drag0.zoom && sl0.zoom === sl1.zoom && sl0.pixels === sl1.pixels,
    `zoom panel1=${sl0.zoom} panel2=${sl1.zoom}`);

  // --- 5. One Undo reverts both ---------------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  const u0 = await readPanel(0);
  const u1 = await readPanel(1);
  ok('one Undo reverts both panels', u0.zoom === drag0.zoom && u1.zoom === drag1.zoom && u0.pixels === u1.pixels,
    `zoom panel1=${u0.zoom} panel2=${u1.zoom}`);

  // --- 6. Turning it off makes them independent again ----------------------
  await page.locator('#syncBtn').click();
  await page.waitForTimeout(150);
  ok('the button returns to the off state', (await page.locator('#syncBtn').getAttribute('aria-pressed')) === 'false');
  await selectPanel(0);
  await page.locator(`${bar(0)} .pctrl-zoom .pcbtn[data-a="out"]`).click();
  await page.waitForTimeout(150);
  const back0 = await readPanel(0);
  const back1 = await readPanel(1);
  ok('after turning it off, actions on panel 1 do not affect panel 2', back0.zoom !== back1.zoom && back1.zoom === u1.zoom,
    `zoom panel1=${back0.zoom} panel2=${back1.zoom}`);

  // --- 7. With unequal cells (3L), only the 1-cell panels sync -------------
  // The tall left panel (index 0) is meant for 3D renderings or photos, so it stays outside sync
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(2).click();
  await page.waitForTimeout(200);
  await page.locator('.lay-btn').nth(2).click();
  await page.waitForTimeout(200);
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'tilt_marker.png'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  ok('3 images loaded into 3L, sync still off', (await page.locator('#syncBtn').getAttribute('aria-pressed')) === 'false');

  // Turning sync on with the tall panel selected aligns nothing at that moment
  await selectPanel(0);
  await page.locator(`${bar(0)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.waitForTimeout(150);
  const tallBefore = await readPanel(0);
  await page.locator('#syncBtn').click();
  await page.waitForTimeout(250);
  const tallOn1 = await readPanel(1);
  const tallOn2 = await readPanel(2);
  ok('turning on with the tall panel selected does not align the two 1-cell panels', tallBefore.zoom !== '1' && tallOn1.zoom === '1' && tallOn2.zoom === '1',
    `zoom tall=${tallBefore.zoom} topRight=${tallOn1.zoom} bottomRight=${tallOn2.zoom}`);

  // Moving the tall panel does not make the others follow
  await page.locator(`${bar(0)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.waitForTimeout(150);
  const tallMoved = await readPanel(0);
  ok('with sync on, zooming the tall panel leaves the two 1-cell panels unchanged',
    tallMoved.zoom !== tallBefore.zoom && (await readPanel(1)).zoom === '1' && (await readPanel(2)).zoom === '1',
    `zoom tall=${tallMoved.zoom}`);

  // Moving a 1-cell panel aligns only the other 1-cell panel
  await selectPanel(1);
  await page.locator(`${bar(1)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.locator(`${bar(1)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.locator(`${bar(1)} .pctrl-zoom .pcbtn[data-a="in"]`).click();
  await page.waitForTimeout(150);
  const sq1 = await readPanel(1);
  const sq2 = await readPanel(2);
  const tallAfter = await readPanel(0);
  ok('zooming a 1-cell panel aligns only the other 1-cell panel; the tall one is unchanged',
    sq1.zoom !== '1' && sq1.zoom !== tallMoved.zoom && same(sq1, sq2) && tallAfter.zoom === tallMoved.zoom && tallAfter.pixels === tallMoved.pixels,
    `zoom topRight=${sq1.zoom} bottomRight=${sq2.zoom} tall=${tallAfter.zoom}`);

  await page.locator('#syncBtn').click();
  await page.waitForTimeout(150);

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'panel_sync_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
