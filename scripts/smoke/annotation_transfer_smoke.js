// ============================================================================
// Drag an annotation to another panel
// ----------------------------------------------------------------------------
// Reproduces duplicating one annotation and carrying it to the next panel, e.g. across 4 CT slices.
//   1. Grabbing an annotation on panel 1 and releasing it over panel 2 makes it panel 2's annotation
//   2. The annotation lands where it was released (the grabbed point stays under the cursor)
//   3. After the move it cannot leave that panel, as before
//   4. Undo brings it back to the original panel
//   5. Carrying an asterisk from a 90°-tilted panel to a zoomed neighbor keeps its on-screen size and direction
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/annotation_transfer_smoke.js
// Output:       scripts/smoke/out/annotation_transfer_results.json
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

  const arrowCount = (i) => page.locator(`.pov[data-panel-index="${i}"] .parrow`).count();
  const arrowBox = (i) => page.locator(`.pov[data-panel-index="${i}"] .parrow`).first().boundingBox();
  const panelBox = (i) => page.locator(`.pov[data-panel-index="${i}"]`).boundingBox();
  const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  // Annotation coordinates are relative to the padding box inside .pov's 2px border, so allow the border width
  const inside = (box, outer) => box.x >= outer.x - 2.5 && box.y >= outer.y - 2.5
    && box.x + box.width <= outer.x + outer.width + 2.5 && box.y + box.height <= outer.y + outer.height + 2.5;
  // Press away from the right (zoom) and bottom (tilt) bars and the annotation in the middle.
  const clickPanel = async (i) => {
    const box = await page.locator(`.pov[data-panel-index="${i}"] canvas`).boundingBox();
    await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8);
    await page.waitForTimeout(150);
  };
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(350);
  };

  // --- Setup: load 2 images and put one arrowhead on panel 1 -----------------
  await page.locator('.cnt-btn').nth(1).click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png'), path.join(FX, 'ct_dummy.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  await clickPanel(0);
  await page.locator('#annotationTypePicker .choice-chip[data-value="arrowhead"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  ok('panel 1 has one annotation', (await arrowCount(0)) === 1 && (await arrowCount(1)) === 0);

  // --- 1 / 2. Carry it to the middle of panel 2 -------------------------------
  const start = center(await arrowBox(0));
  const dest = center(await panelBox(1));
  await drag(start, dest);
  const count0 = await arrowCount(0);
  const count1 = await arrowCount(1);
  ok('releasing over panel 2 moves the annotation to panel 2', count0 === 0 && count1 === 1, `panel1=${count0} panel2=${count1}`);

  const landed = count1 === 1 ? center(await arrowBox(1)) : null;
  const landedOffset = landed ? Math.hypot(landed.x - dest.x, landed.y - dest.y) : Infinity;
  ok('annotation lands where released (grabbed point follows the cursor)', landedOffset < 4, `offset=${landedOffset.toFixed(1)}px`);
  ok('the moved annotation stays selected', count1 === 1 && await page.locator('.pov[data-panel-index="1"] .parrow.active').count() === 1);

  // --- 3. After the move it cannot leave panel 2 ------------------------------
  const p1 = await panelBox(1);
  if (landed) {
    await drag(landed, { x: p1.x + p1.width + 300, y: landed.y });
  }
  const afterBox = (await arrowCount(1)) === 1 ? await arrowBox(1) : null;
  ok('pulling past the right edge of panel 2 keeps it inside panel 2', !!afterBox && inside(afterBox, p1),
    afterBox ? `right=${(afterBox.x + afterBox.width).toFixed(0)} panelRight=${(p1.x + p1.width).toFixed(0)}` : 'no arrow');

  // --- 4. Undo brings it back ------------------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(350);
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(350);
  ok('two Undos return the annotation to panel 1', (await arrowCount(0)) === 1 && (await arrowCount(1)) === 0,
    `panel1=${await arrowCount(0)} panel2=${await arrowCount(1)}`);

  // --- 5. Carrying from a tilted panel to a zoomed one keeps the appearance ----
  // Rotating a panel 90°, placing an asterisk, duplicating it and carrying it to the neighbor used to change
  // its scale and direction on crossing: size is a ratio of the image's short side, angle is image-relative.
  await clickPanel(0);
  await page.locator('.pov.sel .pcslider-rot').fill('90');
  await page.waitForTimeout(200);
  await clickPanel(1);
  await page.locator('.pov.sel .pcslider-zoom').fill('1.5');
  await page.waitForTimeout(200);
  await clickPanel(0);
  await page.locator('#annotationTypePicker .choice-chip[data-value="asterisk"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  const measureActive = () => page.evaluate(() => {
    const el = document.querySelector('.parrow.active');
    const frame = el && el.querySelector('.arrow-frame');
    const svg = el && el.querySelector('svg');
    const match = frame ? /rotate\(([-\d.]+)deg\)/.exec(frame.style.transform) : null;
    return {
      width: svg ? Number(svg.getAttribute('width')) : null,
      height: svg ? Number(svg.getAttribute('height')) : null,
      display: match ? ((Number(match[1]) % 360) + 360) % 360 : null,
    };
  });
  const beforeCarry = await measureActive();
  const asteriskStart = center(await page.locator('.pov[data-panel-index="0"] .parrow.active').boundingBox());
  await drag(asteriskStart, center(await panelBox(1)));
  const afterCarry = await measureActive();
  const carried = (await page.locator('.pov[data-panel-index="1"] .parrow.active').count()) === 1;
  ok('carrying an asterisk from a tilted panel to a zoomed neighbor keeps its on-screen size',
    carried && beforeCarry.width !== null && Math.abs(afterCarry.width - beforeCarry.width) <= 2 && Math.abs(afterCarry.height - beforeCarry.height) <= 2,
    `${beforeCarry.width}x${beforeCarry.height} -> ${afterCarry.width}x${afterCarry.height}`);
  ok('still level on screen (display angle 0°) after being carried', carried && beforeCarry.display === 0 && afterCarry.display === 0,
    `display ${beforeCarry.display} -> ${afterCarry.display}`);

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'annotation_transfer_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})();
