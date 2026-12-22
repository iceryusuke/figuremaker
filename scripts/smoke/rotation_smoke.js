// ============================================================================
// Check of panel tilt correction (rotation) (run manually; not part of npm test)
// ----------------------------------------------------------------------------
// Opens index.html from file:// in Chromium, the main target browser, and checks
// the control bars (right = zoom, bottom = tilt) and that adding rotation does not break input/output.
// The main point is verifying, pixel-wise, that image-relative annotations follow and preview matches export PNG.
//
// Setup (once): npx playwright install chromium
// Run:          uv run scripts/smoke/make_fixtures.py scripts/smoke/fixtures \
//              && node scripts/smoke/rotation_smoke.js
// Output:       scripts/smoke/out/rotation_results.json, rotation_*.png
//
// To run the same check on WebKit, change ENGINE at the end to webkit.
// ============================================================================
const playwright = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const ENGINE = process.env.SMOKE_ENGINE || 'chromium';
const OUT = path.join(__dirname, 'out');
const PAGE = path.resolve(__dirname, '../../index.html');
const FX = path.join(__dirname, 'fixtures');
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const near = (actual, expected, tolerance) => Math.abs(actual - expected) <= tolerance;

// --- Minimal decoder for reading the exported PNG (8-bit, non-interlaced only) ------
function decodePng(buffer) {
  let offset = 8;
  const chunks = [];
  let header = null;

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        depth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    }
    if (type === 'IDAT') chunks.push(Buffer.from(data));
    if (type === 'IEND') break;
    offset += 12 + length;
  }

  if (!header || header.depth !== 8 || header.interlace !== 0) {
    throw new Error(`unsupported PNG: ${JSON.stringify(header)}`);
  }

  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[header.colorType];
  if (!channels) throw new Error(`unsupported color type ${header.colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(chunks));
  const stride = header.width * channels;
  const pixels = Buffer.alloc(header.height * stride);
  let previousRow = Buffer.alloc(stride);

  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));

    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? row[i - channels] : 0;
      const up = previousRow[i];
      const upLeft = i >= channels ? previousRow[i - channels] : 0;
      let value = row[i];

      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += (pa <= pb && pa <= pc) ? left : (pb <= pc ? up : upLeft);
      }
      row[i] = value & 0xff;
    }

    row.copy(pixels, y * stride);
    previousRow = row;
  }

  return { ...header, channels, pixels, stride };
}

// Centroid of bright pixels (marker). Used to track the same point before and after rotation.
function brightCentroid({ width, height, channels, pixels, stride }) {
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * stride + x * channels;
      const r = pixels[i];
      const g = channels >= 3 ? pixels[i + 1] : r;
      const b = channels >= 3 ? pixels[i + 2] : r;
      if (r > 200 && g > 200 && b > 200) {
        sumX += x;
        sumY += y;
        count += 1;
      }
    }
  }

  return count ? { x: sumX / count, y: sumY / count, count } : null;
}

// Principal axis (degrees, 0-180) of the red annotation pixels. Compares annotation direction in preview and export.
function redAxisAngle({ width, height, channels, pixels, stride }) {
  const xs = [];
  const ys = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * stride + x * channels;
      const r = pixels[i];
      const g = channels >= 3 ? pixels[i + 1] : r;
      const b = channels >= 3 ? pixels[i + 2] : r;
      if (r > 140 && g < 90 && b < 90) { xs.push(x); ys.push(y); }
    }
  }

  if (xs.length < 50) return null;

  const meanX = xs.reduce((a, v) => a + v, 0) / xs.length;
  const meanY = ys.reduce((a, v) => a + v, 0) / ys.length;
  let m20 = 0;
  let m02 = 0;
  let m11 = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    m20 += dx * dx;
    m02 += dy * dy;
    m11 += dx * dy;
  }

  const theta = 0.5 * Math.atan2(2 * m11, m20 - m02);
  return { angle: (((theta * 180) / Math.PI) + 180) % 180, count: xs.length };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await playwright[ENGINE].launch();
  const context = await browser.newContext({ locale: 'ja-JP', acceptDownloads: true, viewport: { width: 1440, height: 960 } });
  // The save dialog cannot open in headless, so check via the download path.
  await context.addInitScript(() => { delete window.showSaveFilePicker; });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('file://' + PAGE);
  await page.waitForTimeout(400);

  // --- 1. Startup ------------------------------------------------------------
  const globals = ['FigureLayout', 'Annotations', 'PanelRendering', 'Renderer', 'EditorInteractions', 'AppSnapshot', 'AppConstants'];
  const missing = await page.evaluate((g) => g.filter((n) => typeof window[n] === 'undefined'), globals);
  ok('main modules load from file://', missing.length === 0, missing.join(',') || `${globals.length} modules`);

  // --- 2. Load an image (gap 0 makes preview and output easier to compare) ------
  // "Display" starts collapsed. Chrome Headless Shell 153 cannot fill inputs inside a closed details
  // (treated as invisible), so open it first
  await page.evaluate(() => { document.querySelector('details.sb-sec-support').open = true; });
  await page.locator('#gapPxInput').fill('0');
  await page.locator('#gapPxInput').dispatchEvent('input');
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.locator('#figWrap canvas').first().click({ position: { x: 12, y: 12 } });
  await page.waitForTimeout(150);
  ok('selecting a panel shows 2 control bars', await page.locator('.pov.sel .pctrl').count() === 2);

  // --- 3. Placement (zoom = vertical on the right, tilt = horizontal at the bottom) ----
  const panelBox = await page.locator('.pov.sel').boundingBox();
  const zoomBox = await page.locator('.pcslider-zoom').boundingBox();
  const rotBox = await page.locator('.pcslider-rot').boundingBox();
  const zoomVertical = zoomBox.height > zoomBox.width * 3;
  const zoomOnRight = (zoomBox.x + zoomBox.width / 2) > (panelBox.x + panelBox.width * 0.8);
  ok('zoom slider sits vertically on the right of the panel', zoomVertical && zoomOnRight,
    `size=${Math.round(zoomBox.width)}x${Math.round(zoomBox.height)}, x ratio=${((zoomBox.x - panelBox.x) / panelBox.width).toFixed(2)}`);
  const rotHorizontal = rotBox.width > rotBox.height * 3;
  const rotAtBottom = (rotBox.y + rotBox.height / 2) > (panelBox.y + panelBox.height * 0.8);
  ok('tilt slider sits horizontally at the bottom of the panel', rotHorizontal && rotAtBottom,
    `size=${Math.round(rotBox.width)}x${Math.round(rotBox.height)}, y ratio=${((rotBox.y - panelBox.y) / panelBox.height).toFixed(2)}`);

  const rotAttrs = await page.locator('.pcslider-rot').evaluate((el) => ({ min: el.min, max: el.max, step: el.step, value: el.value }));
  ok('tilt slider is -90 to +90 / step 0.5 / initial 0',
    rotAttrs.min === '-90' && rotAttrs.max === '90' && rotAttrs.step === '0.5' && rotAttrs.value === '0',
    JSON.stringify(rotAttrs));

  // Does up zoom in on the zoom slider (raising the thumb increases the value)?
  const zoomOrientation = await page.locator('.pcslider-zoom').evaluate((el) => {
    const style = getComputedStyle(el);
    return { writingMode: style.writingMode, direction: style.direction, appearance: style.appearance, offsetWidth: el.offsetWidth, offsetHeight: el.offsetHeight };
  });
  // Older Chrome (before 119) cannot handle a vertical range (writing-mode): the thumb stays put and the value
  // jumps to an end. Keep the design of a horizontal range rotated 90° to look vertical.
  // Check both: the pre-rotation box (offset) is wide, and the on-screen (bounding) box is tall.
  ok('zoom slider is a rotated horizontal range (does not rely on a vertical-writing range)',
    zoomOrientation.writingMode === 'horizontal-tb' && zoomOrientation.offsetWidth > zoomOrientation.offsetHeight * 3 && zoomVertical,
    `writing-mode=${zoomOrientation.writingMode}, before rotation ${zoomOrientation.offsetWidth}x${zoomOrientation.offsetHeight}, on screen ${Math.round(zoomBox.width)}x${Math.round(zoomBox.height)}`);
  // Does the pressed position become the value (center ≈ 505%)? Does pulling the thumb up increase it?
  await page.mouse.click(zoomBox.x + zoomBox.width / 2, zoomBox.y + zoomBox.height / 2);
  await page.waitForTimeout(120);
  const zoomAtCenter = (await page.locator('.pov.sel .pclbl-zoom').innerText()).trim();
  const thumbY = zoomBox.y + zoomBox.height / 2;
  await page.mouse.move(zoomBox.x + zoomBox.width / 2, thumbY);
  await page.mouse.down();
  await page.mouse.move(zoomBox.x + zoomBox.width / 2, thumbY - 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  const zoomAfterDragUp = (await page.locator('.pov.sel .pclbl-zoom').innerText()).trim();
  ok('zoom slider takes the value at the pressed position and increases when pulled up',
    near(parseInt(zoomAtCenter, 10), 505, 30) && parseInt(zoomAfterDragUp, 10) > parseInt(zoomAtCenter, 10) + 50,
    `center click→${zoomAtCenter}, 40px up→${zoomAfterDragUp}`);
  await page.locator('.pctrl-zoom [data-a="rst"]').dispatchEvent('click');
  await page.waitForTimeout(150);

  // --- 4. Place an annotation (red, so pixels distinguish it from the white marker) ----
  await page.locator('#arrowColorPicker .color-chip[data-value="red"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(150);
  const annotationBox0 = await page.locator('.parrow').first().boundingBox();
  // Away from the panel center (= rotation axis). At the center it would not move, so following is untested.
  const targetX = panelBox.x + panelBox.width * 0.72;
  const targetY = panelBox.y + panelBox.height * 0.72;
  await page.mouse.move(annotationBox0.x + annotationBox0.width / 2, annotationBox0.y + annotationBox0.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);

  const readGeometry = async () => {
    const canvas = await page.evaluate(() => {
      const c = document.querySelector('#figWrap canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sx = 0; let sy = 0; let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) { const p = i / 4; sx += p % c.width; sy += Math.floor(p / c.width); n += 1; }
      }
      return { width: c.width, height: c.height, marker: n ? { x: sx / n, y: sy / n, n } : null };
    });
    const box = await page.locator('.parrow').first().boundingBox();
    const overlay = await page.locator('.pov.sel').boundingBox();
    return {
      ...canvas,
      annotation: { x: box.x + box.width / 2 - overlay.x, y: box.y + box.height / 2 - overlay.y },
    };
  };

  // Direction of the annotation in the preview. Reads the rotation component of the CSS transform.
  const frameAngle = () => page.locator('.parrow .arrow-frame').first().evaluate((el) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return (((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI) + 360) % 360;
  });

  const before = await readGeometry();
  const frameAngleBefore = await frameAngle();
  ok('marker is detectable in the preview', !!before.marker && before.marker.n > 500, before.marker ? `pixels=${before.marker.n}` : 'not detected');

  // --- 4.5 Does missing the slider by a few px avoid falling through to image drag? ----
  // The visible line is thin, but the clickable band must be wider than it,
  // or every miss turns straight into a drag that moves the panel image.
  // At 0° the thumb (17px) sits at the track center, so always press away from the center.
  const PROBE_X_RATIO = 0.75;
  const resetRotation = async () => {
    await page.locator('.pctrl-rot [data-a="rst"]').dispatchEvent('click');
    await page.waitForTimeout(120);
  };

  // Reference is the center of the visible line (= center of the frame), not the input's outer box.
  // Widening the hit area changes the outer box, so that reference would move the measuring points.
  const probeMiss = async (offsetY) => {
    const track = await page.locator('.pov.sel .pcslider-rot').boundingBox();
    const x = track.x + track.width * PROBE_X_RATIO;
    const y = track.y + track.height / 2 + offsetY;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Whether the image was grabbed is read directly from the body class added at drag start.
    const grabbed = await page.evaluate(() => document.body.classList.contains('panel-grabbing'));
    // Move upward. Moving 30px down leaves the panel, which deselects it when the press fell through.
    await page.mouse.move(x, y - 30, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    // A fall-through may have deselected, so reselect before reading.
    if (await page.locator('.pov.sel').count() === 0) {
      await page.locator('#figWrap canvas').first().click({ position: { x: 12, y: 12 } });
      await page.waitForTimeout(150);
    }
    const rotation = Number(await page.locator('.pov.sel .pcslider-rot').inputValue());
    await resetRotation();
    return { offsetY, grabbed, rotation };
  };

  const missProbes = [];
  // Before the fix only 5px above/below the line center worked; beyond that the press hit the canvas (measured).
  for (const offset of [-10, -6, 6, 10]) missProbes.push(await probeMiss(offset));
  const fellThrough = missProbes.filter((p) => p.grabbed);
  ok('missing the tilt slider by a few px vertically does not start a panel image drag', fellThrough.length === 0,
    fellThrough.length
      ? `image grabbed at: ${fellThrough.map((p) => `${p.offsetY > 0 ? 'below ' : 'above '}${Math.abs(p.offsetY)}px`).join(', ')} (away from the thumb, at ${PROBE_X_RATIO} of track width)`
      : `no fall-through at the 4 points 6/10px above and below the line center`);

  // Is the off-line press accepted as a slider operation?
  const caughtBySlider = missProbes.filter((p) => p.rotation !== 0);
  ok('pressing a few px above/below the track operates the tilt slider', caughtBySlider.length === missProbes.length,
    missProbes.map((p) => `${p.offsetY > 0 ? 'below ' : 'above '}${Math.abs(p.offsetY)}px→${p.rotation}°`).join(', '));

  await resetRotation();

  // The zoom slider (vertical) has the same structure, so check left/right misses by the same criteria.
  const probeZoomMiss = async (offsetX) => {
    const track = await page.locator('.pov.sel .pcslider-zoom').boundingBox();
    const x = track.x + track.width / 2 + offsetX;
    const y = track.y + track.height * 0.25; // away from the thumb (center)
    await page.mouse.move(x, y);
    await page.mouse.down();
    const grabbed = await page.evaluate(() => document.body.classList.contains('panel-grabbing'));
    await page.mouse.move(x, y - 20, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    if (await page.locator('.pov.sel').count() === 0) {
      await page.locator('#figWrap canvas').first().click({ position: { x: 12, y: 12 } });
      await page.waitForTimeout(150);
    }
    const zoom = (await page.locator('.pov.sel .pclbl-zoom').innerText()).trim();
    await page.locator('.pctrl-zoom [data-a="rst"]').dispatchEvent('click');
    await page.waitForTimeout(120);
    return { offsetX, grabbed, zoom };
  };

  const zoomProbes = [];
  for (const offset of [-10, -6, 6, 10]) zoomProbes.push(await probeZoomMiss(offset));
  const zoomFellThrough = zoomProbes.filter((p) => p.grabbed);
  ok('missing the zoom slider by a few px horizontally does not start a panel image drag', zoomFellThrough.length === 0,
    zoomFellThrough.length
      ? `image grabbed at: ${zoomFellThrough.map((p) => `${p.offsetX > 0 ? 'right ' : 'left '}${Math.abs(p.offsetX)}px`).join(', ')}`
      : zoomProbes.map((p) => `${p.offsetX > 0 ? 'right ' : 'left '}${Math.abs(p.offsetX)}px→${p.zoom}`).join(', '));

  // --- 5. Rotate -------------------------------------------------------------
  const ROTATION = 20;
  await page.locator('.pcslider-rot').fill(String(ROTATION));
  await page.waitForTimeout(250);
  const after = await readGeometry();
  const rotLabel = (await page.locator('.pclbl-rot').innerText()).trim();
  ok('tilt slider readout is +20.0°', rotLabel === '+20.0°', `label: "${rotLabel}"`);

  // Have the marker and annotation rotated by the same angle around the panel frame center?
  const pivot = { x: before.width / 2, y: before.height / 2 };
  const turnOf = (p0, p1) => {
    const a0 = Math.atan2(p0.y - pivot.y, p0.x - pivot.x);
    const a1 = Math.atan2(p1.y - pivot.y, p1.x - pivot.x);
    return ((((a1 - a0) * 180) / Math.PI) + 540) % 360 - 180;
  };
  const markerTurn = turnOf(before.marker, after.marker);
  const annotationTurn = turnOf(before.annotation, after.annotation);
  ok('image rotates 20° around the panel center', near(markerTurn, ROTATION, 1.2), `measured ${markerTurn.toFixed(2)}°`);
  ok('annotation follows, rotating by the same amount as the image', near(annotationTurn, ROTATION, 1.5) && near(annotationTurn - markerTurn, 0, 1.5),
    `annotation ${annotationTurn.toFixed(2)}° / image ${markerTurn.toFixed(2)}°`);

  // Does the direction rotate too, not just the position? This is the crux of "annotations rotate with the image".
  const frameAngleAfter = await frameAngle();
  const frameTurn = ((frameAngleAfter - frameAngleBefore + 540) % 360) - 180;
  ok('annotation direction also rotates by the panel tilt', near(frameTurn, ROTATION, 0.6),
    `${frameAngleBefore.toFixed(1)}° → ${frameAngleAfter.toFixed(1)}° (diff ${frameTurn.toFixed(2)}°)`);

  const radius = (p) => Math.hypot(p.x - pivot.x, p.y - pivot.y);
  ok('annotation stays on the same image point under rotation (same distance from center)',
    near(radius(after.annotation), radius(before.annotation), 3) && near(radius(after.marker), radius(before.marker), 3),
    `annotation ${radius(before.annotation).toFixed(1)}→${radius(after.annotation).toFixed(1)}, image ${radius(before.marker).toFixed(1)}→${radius(after.marker).toFixed(1)}`);

  await page.screenshot({ path: path.join(OUT, `rotation_${ENGINE}_preview.png`) });

  // --- 6. Does the exported PNG match the preview? ----------------------------
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }).catch(() => null),
    page.locator('#exportBtn').click(),
  ]);
  let exportDetail = 'no download event fired';
  let exportMatches = false;
  let exportAngleMatches = false;
  let exportAngleDetail = 'no download event fired';
  let hasPhys = false;
  if (download) {
    const pngPath = path.join(OUT, `rotation_${ENGINE}_export.png`);
    await download.saveAs(pngPath);
    const buffer = fs.readFileSync(pngPath);
    hasPhys = buffer.includes('pHYs');
    const image = decodePng(buffer);
    const exported = brightCentroid(image);
    const previewRatio = { x: after.marker.x / after.width, y: after.marker.y / after.height };
    const exportRatio = { x: exported.x / image.width, y: exported.y / image.height };
    exportMatches = near(exportRatio.x, previewRatio.x, 0.01) && near(exportRatio.y, previewRatio.y, 0.01);
    exportDetail = `preview(${previewRatio.x.toFixed(3)}, ${previewRatio.y.toFixed(3)}) / export(${exportRatio.x.toFixed(3)}, ${exportRatio.y.toFixed(3)}) @ ${image.width}x${image.height}`;

    // Preview uses a CSS transform, export uses canvas rotate: separate paths. Compare directions pixel-wise.
    const axis = redAxisAngle(image);
    const previewAxis = frameAngleAfter % 180;
    const axisDiff = axis ? ((((axis.angle - previewAxis) % 180) + 270) % 180) - 90 : null;
    exportAngleMatches = axis !== null && near(axisDiff, 0, 3);
    exportAngleDetail = axis
      ? `preview ${previewAxis.toFixed(1)}° / export ${axis.angle.toFixed(1)}° (diff ${axisDiff.toFixed(2)}°, ${axis.count} pixels)`
      : 'red annotation not detected in the exported PNG';
  }
  ok('exported PNG of a tilted panel draws at the same position as the preview', exportMatches, exportDetail);
  ok('annotation direction in the exported PNG matches the preview', exportAngleMatches, exportAngleDetail);
  ok('exported PNG carries DPI (pHYs)', hasPhys);

  // --- 7. ± buttons and the 0° button -----------------------------------------
  // The workspace zoom pill (#stageZoomWrap) used to float at the bottom right of the workspace and hid the
  // right end of the panel control bar when the figure reached there. It is now in the bar above the preview,
  // so they should not overlap. If it regresses (the pill floats again), this catches it.
  const pillBox = await page.locator('#stageZoomWrap').boundingBox();
  const resetBox = await page.locator('.pctrl-rot [data-a="rst"]').boundingBox();
  const overlapsPill = !(resetBox.x + resetBox.width < pillBox.x || pillBox.x + pillBox.width < resetBox.x
    || resetBox.y + resetBox.height < pillBox.y || pillBox.y + pillBox.height < resetBox.y);
  ok('right end of the tilt bar is not hidden by the workspace zoom pill', !overlapsPill,
    overlapsPill ? 'the pill covers the right end of the control bar (+ / 0°)' : '');

  await page.locator('.pctrl-rot [data-a="cw"]').dispatchEvent('click');
  await page.waitForTimeout(120);
  const afterStep = (await page.locator('.pclbl-rot').innerText()).trim();
  await page.locator('.pctrl-rot [data-a="ccw"]').dispatchEvent('click');
  await page.locator('.pctrl-rot [data-a="ccw"]').dispatchEvent('click');
  await page.waitForTimeout(120);
  const afterBack = (await page.locator('.pclbl-rot').innerText()).trim();
  ok('+ / − buttons step by 0.5°', afterStep === '+20.5°' && afterBack === '+19.5°', `${afterStep} → ${afterBack}`);

  await page.locator('.pctrl-rot [data-a="rst"]').dispatchEvent('click');
  await page.waitForTimeout(200);
  const afterReset = (await page.locator('.pclbl-rot').innerText()).trim();
  const resetGeometry = await readGeometry();
  ok('0° button resets the tilt', afterReset === '0.0°' && near(turnOf(before.marker, resetGeometry.marker), 0, 1), `label: "${afterReset}"`);

  // --- 8. Undo / Redo ------------------------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(250);
  const afterUndo = (await page.locator('.pclbl-rot').innerText()).trim();
  ok('Undo restores the tilt from before the 0° reset', afterUndo === '+19.5°', `label: "${afterUndo}"`);
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(250);
  const afterRedo = (await page.locator('.pclbl-rot').innerText()).trim();
  ok('Redo goes forward to 0° again', afterRedo === '0.0°', `label: "${afterRedo}"`);

  // --- 9. Dragging while tilted: does the image move the same way as the pointer? -----
  await page.locator('.pcslider-rot').fill('90');
  await page.waitForTimeout(200);
  const beforeDrag = await readGeometry();
  const dragStart = { x: panelBox.x + panelBox.width * 0.5, y: panelBox.y + panelBox.height * 0.5 };
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 60, dragStart.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const afterDrag = await readGeometry();
  const movedX = afterDrag.marker.x - beforeDrag.marker.x;
  const movedY = afterDrag.marker.y - beforeDrag.marker.y;
  ok('at 90° tilt, dragging still moves the image the same way as the pointer',
    movedX > 40 && Math.abs(movedY) < 12, `movement dx=${movedX.toFixed(1)}, dy=${movedY.toFixed(1)}`);

  await page.locator('.pctrl-rot [data-a="rst"]').dispatchEvent('click');
  await page.locator('.pctrl-zoom [data-a="rst"]').dispatchEvent('click');
  await page.waitForTimeout(200);

  // --- 10. Regression of existing features -----------------------------------
  const zoomLabelBefore = (await page.locator('.pclbl-zoom').innerText()).trim();
  await page.mouse.move(panelBox.x + panelBox.width * 0.4, panelBox.y + panelBox.height * 0.4);
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(200);
  const zoomLabelAfter = (await page.locator('.pclbl-zoom').innerText()).trim();
  ok('wheel zoom works and the % readout on the right updates', zoomLabelBefore === '100%' && zoomLabelAfter !== '100%', `${zoomLabelBefore} → ${zoomLabelAfter}`);

  // With annotations present, the "keep annotations inside" limit caps the zoom, so delete them first.
  // Deletion is handled on mousedown (interactions.js).
  await page.locator('.parrow .arrow-action.delete').first().dispatchEvent('mousedown');
  await page.waitForTimeout(200);
  await page.locator('.pcslider-zoom').fill('2');
  await page.waitForTimeout(200);
  const zoomBySlider = (await page.locator('.pclbl-zoom').innerText()).trim();
  ok('the right zoom slider changes the zoom', zoomBySlider === '200%', `label: "${zoomBySlider}"`);

  // --- Do the thumbs show the current value themselves? ---------------------
  // With a plain white dot, neither which slider it was nor its current value could be read.
  // Tilt shows the direction of an inner line, zoom the size of an inner down triangle (.pcslider-rot / .pcslider-zoom in styles.css).
  const thumbMarkAt200 = await page.locator('.pcslider-zoom').evaluate((el) => el.style.getPropertyValue('--pcthumb-mark'));
  await page.locator('.pcslider-zoom').fill('0.4');
  await page.waitForTimeout(150);
  const thumbMarkAt40 = await page.locator('.pcslider-zoom').evaluate((el) => el.style.getPropertyValue('--pcthumb-mark'));
  ok('zoom thumb triangle grows with the zoom',
    parseFloat(thumbMarkAt200) > parseFloat(thumbMarkAt40) + 1,
    `40%=${thumbMarkAt40} / 200%=${thumbMarkAt200}`);
  await page.locator('.pcslider-zoom').fill('1');
  await page.waitForTimeout(150);

  await page.locator('.pcslider-rot').fill('12');
  await page.waitForTimeout(150);
  const thumbAngleAt12 = await page.locator('.pcslider-rot').evaluate((el) => el.style.getPropertyValue('--pcthumb-angle'));
  await page.locator('.pctrl-rot [data-a="rst"]').dispatchEvent('click');
  await page.waitForTimeout(150);
  const thumbAngleAtZero = await page.locator('.pcslider-rot').evaluate((el) => el.style.getPropertyValue('--pcthumb-angle'));
  ok('tilt thumb line follows the angle (horizontal at 0°)',
    thumbAngleAt12 === '12deg' && thumbAngleAtZero === '0deg',
    `+12°=${thumbAngleAt12} / 0°=${thumbAngleAtZero}`);

  const grayBtn = page.locator('.pmode-opt', { hasText: /gray/i }).first();
  const grayBefore = await page.evaluate(() => {
    const c = document.querySelector('#figWrap canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h;
  });
  await grayBtn.click();
  await page.waitForTimeout(200);
  const grayActive = await page.locator('.pmode-row .pmode-opt.active').first().innerText();
  ok('Gray / Color toggle works', /gray/i.test(grayActive), `active="${grayActive.trim()}", hash=${grayBefore}`);

  const copiedText = await page.evaluate(() => window.I18n.t('export.copied'));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.locator('#copyBtn').click();
  await page.waitForTimeout(800);
  const copyLabel = (await page.locator('#copyBtn .out-btn-copy-label').innerText()).trim();
  ok('copy to clipboard works', copyLabel === copiedText, `label: "${copyLabel}"`);

  // Even with a ClipboardItem that rejects a Promise (before Chrome 96; older builds such as 88 failed to copy),
  // falling back to a Blob must work. Reproduce by replacing ClipboardItem with one that throws on a Promise.
  // This is not a real old Chrome (it cannot be launched here), so it only proves a non-Promise path remains.
  // The detection result is remembered once, so reload before replacing
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const Orig = window.ClipboardItem;
    window.ClipboardItem = function (items, options) {
      Object.values(items).forEach((value) => {
        if (!(value instanceof Blob)) throw new TypeError('ClipboardItem value must be a Blob (pre-96 emulation)');
      });
      return new Orig(items, options);
    };
  });
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 });
  await page.locator('#copyBtn').click();
  await page.waitForTimeout(800);
  const copyLabelOld = (await page.locator('#copyBtn .out-btn-copy-label').innerText()).trim();
  ok('with a ClipboardItem that rejects Promises (before Chrome 96), copy still works by falling back to a Blob',
    copyLabelOld === copiedText, `label: "${copyLabelOld}"`);

  await page.locator('#cntRow button', { hasText: /^2$/ }).first().click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy_lzw.tif')]);
  await page.waitForTimeout(900);
  ok('LZW-compressed TIFF loading still works', (await page.locator('#plist img').count()) === 2, `thumbnails=${await page.locator('#plist img').count()}`);

  // --- 11. Does the 0° thumb line up with the panel's center guide? (all layouts) ----
  // Panel widths change with image count and layout, so check every combination.
  const misaligned = [];
  let checkedCells = 0;
  for (let count = 1; count <= 6; count += 1) {
    await page.locator('#resetBtn').click();
    await page.waitForTimeout(120);
    await page.locator('#cntRow button', { hasText: new RegExp(`^${count}$`) }).first().click();
    await page.setInputFiles('#fileInput', new Array(count).fill(path.join(FX, 'tilt_marker.png')));
    await page.waitForFunction((n) => document.querySelectorAll('#plist img').length === n, count, { timeout: 8000 });
    const layoutCount = await page.locator('#layGrid .lay-btn').count();

    for (let layoutIndex = 0; layoutIndex < layoutCount; layoutIndex += 1) {
      await page.locator('#layGrid .lay-btn').nth(layoutIndex).click();
      await page.waitForTimeout(120);

      for (const panelIndex of [0, count - 1]) {
        await page.locator('.pov').nth(panelIndex).click({ position: { x: 6, y: 6 } });
        await page.waitForTimeout(80);
        const grid = await page.locator('.pov.sel .pgrid').boundingBox();
        const track = await page.locator('.pov.sel .pcslider-rot').boundingBox();
        const gridCenter = grid.x + grid.width / 2;
        const trackCenter = track.x + track.width / 2;
        checkedCells += 1;
        if (Math.abs(trackCenter - gridCenter) > 1) {
          misaligned.push(`${count} images/layout${layoutIndex}/panel${panelIndex}: offset ${(trackCenter - gridCenter).toFixed(1)}px`);
        }
      }
    }
  }
  ok('0° thumb lines up with the panel center guide (all counts and layouts)', misaligned.length === 0,
    misaligned.length ? misaligned.slice(0, 4).join(' / ') : `${checkedCells} cells centered`);

  ok('no page or console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  // blob: is a URL pointing to a loaded image file within the page. It is not external communication
  const nonFile = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('blob:'));
  ok('no requests other than file://', nonFile.length === 0, nonFile.slice(0, 3).join(',') || `${requests.length} requests`);

  await page.screenshot({ path: path.join(OUT, `rotation_${ENGINE}_final.png`) });
  console.log('\nzoom slider CSS:', JSON.stringify(zoomOrientation));
  console.log(`${results.filter((r) => r.pass).length}/${results.length} pass`);
  fs.writeFileSync(path.join(OUT, `rotation_results_${ENGINE}.json`), JSON.stringify({ engine: ENGINE, zoomOrientation, results, errors }, null, 2));
  await browser.close();
  process.exit(results.every((r) => r.pass) ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(1); });
