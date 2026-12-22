// ============================================================================
// Asterisk and dashed arrow
// ----------------------------------------------------------------------------
// A survey of figure legends in published papers turned up two symbols that were in real use but could not
// be drawn with the four existing kinds, so they were added.
//   1. The `asterisk` kind can be added. No line-style field is shown
//   2. Pressing `arrow` with an asterisk selected turns it into an arrow, and the line-style field appears
//   3. Setting the arrow's line style to `dashed` dashes the shaft and shows the dash-pattern field
//   4. Export (canvas) also draws the asterisk, and the dashed shaft has gaps
//   5. Undo turns dashed back into solid
//   6. An annotation added after tilting a panel is not tilted on screen
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/annotation_symbols_smoke.js
// Output:       scripts/smoke/out/annotation_symbols_results.json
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

  const visible = (id) => page.locator(`#${id}`).isVisible();
  const selectedSvg = () => page.locator('.parrow.active svg').first();

  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const canvasBox = await page.locator('.pov[data-panel-index="0"] canvas').boundingBox();
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.2, canvasBox.y + canvasBox.height * 0.8);
  await page.waitForTimeout(150);

  // --- 1. Asterisk -------------------------------------------------------------
  await page.locator('#annotationTypePicker .choice-chip[data-value="asterisk"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  const asteriskLines = await selectedSvg().locator('line').count();
  ok('adding an asterisk draws it as 3 lines (6 arms)', asteriskLines === 3, `line=${asteriskLines}`);
  ok('no line-style field for an asterisk', !(await visible('outlineLineStyleField')));
  await page.locator('#annotationComposer').screenshot({ path: path.join(OUT, 'annotation_symbols_asterisk.png') });

  // --- 2. Switch the kind to arrow ---------------------------------------------
  await page.locator('#annotationTypePicker .choice-chip[data-value="arrow"]').click();
  await page.waitForTimeout(250);
  const type = await page.evaluate(() => document.getElementById('annotationType').value);
  ok('pressing `arrow` with an asterisk selected turns it into an arrow', type === 'arrow' && (await page.locator('.parrow').count()) === 1, `type=${type}`);
  ok('line-style field is shown for an arrow', await visible('outlineLineStyleField'));
  ok('no dash-pattern field while the line is solid', !(await visible('outlineDashPatternField')));

  // --- 3. Dashed arrow ---------------------------------------------------------
  await page.locator('#outlineLineStylePicker .line-style-chip[data-value="dashed"]').click();
  await page.waitForTimeout(250);
  const dash = await selectedSvg().locator('line[stroke-dasharray]').count();
  ok('setting the line style to dashed dashes the arrow shaft', dash === 1, `dashed line=${dash}`);
  ok('dash-pattern field is shown', await visible('outlineDashPatternField'));
  await page.locator('#annotationComposer').screenshot({ path: path.join(OUT, 'annotation_symbols_dashed_arrow.png') });
  await page.locator('.pov[data-panel-index="0"]').screenshot({ path: path.join(OUT, 'annotation_symbols_panel.png') });

  // --- 4. Drawing on the export side -------------------------------------------
  const drawn = await page.evaluate(() => {
    const paint = (annotation) => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 400;
      const context = canvas.getContext('2d');
      window.Annotations.drawAnnotationOnCanvas(context, annotation, 400, 400);
      return context.getImageData(0, 0, 400, 400).data;
    };
    const base = { id: 'x', x: 0.5, y: 0.5, angle: 0, scale: 1, color: 'white' };
    const asterisk = paint({ ...base, type: 'asterisk', widthScale: 0.2, heightScale: 0.2 });
    let asteriskPixels = 0;
    for (let i = 3; i < asterisk.length; i += 4) if (asterisk[i] > 0) asteriskPixels += 1;
    // Center, and between arms (30px right of center falls in the empty gap between the 30° and 150° arms)
    const alphaAt = (data, x, y) => data[(y * 400 + x) * 4 + 3];
    const asteriskCenter = alphaAt(asterisk, 200, 200);
    const asteriskTop = alphaAt(asterisk, 200, 200 - 30);
    const asteriskGap = alphaAt(asterisk, 200 + 30, 200);

    const arrow = paint({ ...base, type: 'arrow', widthScale: 0.8, heightScale: 0.12, headLengthScale: 0.1, lineStyle: 'dashed', dashPattern: 'classic' });
    let transitions = 0;
    let previous = null;
    for (let x = 45; x < 270; x += 1) {
      const on = alphaAt(arrow, x, 200) > 0;
      if (previous !== null && on !== previous) transitions += 1;
      previous = on;
    }
    return { asteriskPixels, asteriskCenter, asteriskTop, asteriskGap, transitions };
  });
  ok('export draws the asterisk (center and top arm painted, gap between arms empty)',
    drawn.asteriskPixels > 0 && drawn.asteriskCenter > 0 && drawn.asteriskTop > 0 && drawn.asteriskGap === 0,
    JSON.stringify(drawn));
  ok('exported dashed arrow has gaps in its shaft', drawn.transitions >= 4, `transitions=${drawn.transitions}`);

  // --- 5. Undo ---------------------------------------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  const solidAgain = await page.evaluate(() => {
    const svg = document.querySelector('.parrow svg');
    return !!svg && !svg.querySelector('line[stroke-dasharray]') && !!svg.querySelector('polygon');
  });
  ok('one Undo turns dashed back into solid', solidAgain);

  // --- 6. New annotation on a tilted panel -------------------------------------
  // An annotation (notably the asterisk) placed after tilting the image used to appear tilted.
  // The annotation angle is relative to the image, so the default 0 showed up rotated by the panel tilt.
  await page.locator('.pov.sel .pcslider-rot').fill('15');
  await page.waitForTimeout(250);
  await page.locator('#annotationTypePicker .choice-chip[data-value="asterisk"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  const tilted = await page.evaluate(() => {
    const frame = document.querySelector('.parrow.active .arrow-frame');
    const match = frame ? /rotate\(([-\d.]+)deg\)/.exec(frame.style.transform) : null;
    return { display: match ? Number(match[1]) : null };
  });
  // angle is stored normalized to 0-360, so the display angle may come back as 360° (same direction as 0°)
  const levelOnScreen = tilted.display !== null && ((tilted.display % 360) + 360) % 360 === 0;
  ok('asterisk added to a tilted panel is level on screen (display angle 0°)', levelOnScreen, JSON.stringify(tilted));
  await page.locator('.pov[data-panel-index="0"]').screenshot({ path: path.join(OUT, 'annotation_symbols_tilted_panel.png') });

  // --- 7. Shrink an annotation on a zoomed panel -------------------------------
  // An asterisk placed on a heavily zoomed panel used to be impossible to shrink any further.
  // The size minimum (width 0.05, height 0.03) stayed fixed relative to the zoomed image, so it was larger
  // than the corrected size at creation (0.08 / zoom) and the annotation jumped to 0.05 as soon as touched.
  await page.locator('.pov.sel .pcslider-rot').fill('0');
  await page.locator('.pov.sel .pcslider-zoom').fill('5');
  await page.waitForTimeout(250);
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(250);
  const measureActive = () => page.evaluate(() => {
    const svg = document.querySelector('.parrow.active svg');
    return { px: svg ? Math.round(svg.getBoundingClientRect().width) : null };
  });
  const beforeShrink = await measureActive();
  const scaleHandle = page.locator('.parrow.active [data-handle="scale"]');
  const handleBox = await scaleHandle.boundingBox();
  const activeBox = await page.locator('.parrow.active').boundingBox();
  const centerX = activeBox.x + activeBox.width / 2;
  const centerY = activeBox.y + activeBox.height / 2;
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(centerX + 4, centerY + 4, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const afterShrink = await measureActive();
  // Before the fix it stopped at minimum 0.05 × zoomed short side (about 190px), only a bit over 60% of original
  ok('on a 5x panel, dragging a new asterisk in to its center shrinks it below 1/4 of the original',
    beforeShrink.px !== null && afterShrink.px !== null && afterShrink.px < beforeShrink.px / 4,
    `before=${JSON.stringify(beforeShrink)} after=${JSON.stringify(afterShrink)}`);

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'annotation_symbols_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})();
