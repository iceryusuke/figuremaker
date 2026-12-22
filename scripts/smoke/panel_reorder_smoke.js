// ============================================================================
// Smoke test for panel reorder (dragging rows in the left sidebar). Run manually; not part of npm test.
// ----------------------------------------------------------------------------
// Checks that dropping on the middle of a row swaps, dropping on a row boundary inserts, marked rows
// move together, and that "when a panel moves, its contents (zoom, tilt, color mode, annotations)
// move with it". Also confirms that existing actions (click to select, ↺, ✕) were not broken by
// drag support.
//
// Setup (once): npx playwright install chromium
// Run:          node scripts/smoke/panel_reorder_smoke.js
// Output:       scripts/smoke/out/panel_reorder_results.json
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

  // Track the order by file name; all that matters is which image sits in which slot.
  // Empty slots are treated as null (the .pname of an empty row holds a hint text)
  const order = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('.pitem')).map((item) =>
      (item.classList.contains('empty') ? null : item.querySelector('.pname')?.textContent?.trim() || null)));

  const markedCount = () => page.locator('.pmark.on').count();

  // Drop at a ratio of the row height: 0.5 is the middle (swap), 0.05 / 0.95 are the boundaries (insert).
  // Grab by the thumbnail. The middle of the row carries the Gray/Color toggle and ↺ / ✕, which are
  // (by design) excluded from dragging.
  // The sidebar is tall, and the panel list can be outside the visible area at its default position.
  // Bring the whole list to the middle of the view before measuring coordinates.
  // (`scrollIntoViewIfNeeded` is unreliable inside a clipped scroll region)
  const revealList = async () => {
    await page.evaluate(() => document.getElementById('plist').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(140);
  };

  const grabPoint = async (index) => {
    await revealList();
    const thumb = await page.locator('.pitem').nth(index).locator('.pthumb, .pthumb-e').boundingBox();
    return { x: thumb.x + thumb.width * 0.5, y: thumb.y + thumb.height * 0.5 };
  };

  const dragRow = async (fromIndex, toIndex, ratio) => {
    const from = await grabPoint(fromIndex);
    const to = await page.locator('.pitem').nth(toIndex).boundingBox();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Clearly exceed the threshold (5px) before moving to the in-drag position
    await page.mouse.move(from.x, from.y + 12, { steps: 4 });
    await page.mouse.move(to.x + to.width * 0.5, to.y + to.height * ratio, { steps: 10 });
    await page.waitForTimeout(120);
    const indicator = await page.evaluate(() => {
      const row = document.querySelector('.pitem.drop-swap, .pitem.drop-before, .pitem.drop-after');
      // The lifted card appears only when a single panel is moved. Check it while still holding
      const float = document.querySelector('.pdrag-float');
      const hasFloat = !!float;
      // Number of annotations and presence of the label on the card. The cell below is faded, so
      // anything missing from the card would look like "annotations vanish only while moving"
      const floatAnnotations = float ? float.querySelectorAll('.parrow').length : 0;
      const floatHasLabel = !!float?.querySelector('.pbadge');
      // Numbers shown on preview cells, so what moves can be read by number without remembering colors
      const carriedNums = Array.from(document.querySelectorAll('.pov-carried .pov-drag-num')).map((el) => el.textContent).sort().join(',');
      // Whether the thumbnail on the drag tag is the empty-slot marker (stripes). Used when grabbing an empty row
      const ghostEmpty = !!document.querySelector('.pdrag-ghost .pdrag-thumb.empty');
      if (!row) return { hasFloat, floatAnnotations, floatHasLabel, carriedNums, ghostEmpty, slot: null, kind: null };
      const kind = ['drop-swap', 'drop-before', 'drop-after'].find((c) => row.classList.contains(c));
      // The insert line spans the full row width. If it shares a pseudo-element with the grip, it shrinks to a dot
      const pseudo = kind === 'drop-before' ? '::before' : kind === 'drop-after' ? '::after' : null;
      const lineWidth = pseudo ? parseFloat(getComputedStyle(row, pseudo).width) : null;
      return {
        hasFloat,
        floatAnnotations,
        floatHasLabel,
        carriedNums,
        ghostEmpty,
        slot: row.dataset.slot,
        kind,
        lineWidth,
        rowWidth: row.offsetWidth,
      };
    });
    await page.mouse.up();
    await page.waitForTimeout(250);
    return indicator;
  };

  // --- 1. Load 4 images ----------------------------------------------------
  await page.locator('.cnt-btn').nth(3).click();
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'ct_dummy_lzw.tif'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);

  const initial = await order();
  ok('4 panels are loaded', initial.filter(Boolean).length === 4, JSON.stringify(initial));
  ok('each panel row has one selection mark for reordering', await page.locator('.pitem .pmark').count() === 4);
  ok('the reorder hint is shown when there are 2 or more slots',
    await page.locator('#plistHint').isVisible());

  // --- 1b. Grip at the start of the row --------------------------------------
  // It is not obvious which part of a row can be grabbed, so each row starts with a grip (dot column).
  // Check that it can be dragged from there, and that it has the same position and size on every row.
  const gripState = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('.pitem:not(.empty)')).map((row) => {
      const grip = row.querySelector('.pgrip');
      const mark = row.querySelector('.pmark');
      if (!grip) return { width: 0, height: 0, left: null, beforeMark: false };
      return {
        width: grip.offsetWidth,
        height: grip.offsetHeight,
        left: grip.offsetLeft,
        // The grip sits to the left of the number circle
        beforeMark: mark ? grip.offsetLeft + grip.offsetWidth <= mark.offsetLeft : false,
      };
    }));
  const grips = await gripState();
  ok('each row has a grip at its start', grips.length === 4 && grips.every((g) => g.width > 0 && g.height > 0), JSON.stringify(grips));
  ok('the grip is left of the number circle', grips.every((g) => g.beforeMark), JSON.stringify(grips));
  ok('the grip has the same position and size on every row',
    grips.every((g) => g.width === grips[0].width && g.height === grips[0].height && g.left === grips[0].left),
    JSON.stringify(grips));
  // Without a grip, grab the left edge of the row (no TypeError on a missing element; the FAIL above remains)
  const gripPoint = async (index) => {
    await revealList();
    const row = page.locator('.pitem').nth(index);
    const grip = await row.locator('.pgrip').boundingBox().catch(() => null);
    if (grip) return { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
    const box = await row.boundingBox();
    return { x: box.x + 4, y: box.y + box.height / 2 };
  };
  const beforeGrip = await order();
  const gripFrom = await gripPoint(0);
  const gripTo = await page.locator('.pitem').nth(1).boundingBox();
  await page.mouse.move(gripFrom.x, gripFrom.y);
  await page.mouse.down();
  await page.mouse.move(gripFrom.x, gripFrom.y + 12, { steps: 4 });
  await page.mouse.move(gripTo.x + gripTo.width * 0.5, gripTo.y + gripTo.height * 0.5, { steps: 10 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(250);
  const afterGrip = await order();
  ok('rows can be dragged by the grip',
    afterGrip[0] === beforeGrip[1] && afterGrip[1] === beforeGrip[0],
    `${JSON.stringify(beforeGrip)} -> ${JSON.stringify(afterGrip)}`);
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  ok('reordering by the grip is also reverted by Undo', JSON.stringify(await order()) === JSON.stringify(beforeGrip));

  // --- 2. Drop on the middle of a row -> swap ------------------------------
  const swapIndicator = await dragRow(0, 2, 0.5);
  const afterSwap = await order();
  ok('hovering over the middle shows the swap indicator (frame)',
    swapIndicator?.kind === 'drop-swap' && swapIndicator?.slot === '2',
    JSON.stringify(swapIndicator));
  ok('dropping on the middle of a row swaps just those 2 panels',
    afterSwap[0] === initial[2] && afterSwap[2] === initial[0]
    && afterSwap[1] === initial[1] && afterSwap[3] === initial[3],
    `${JSON.stringify(initial)} -> ${JSON.stringify(afterSwap)}`);

  // --- 3. Drop on a row boundary -> insert ---------------------------------
  const before = await order();
  const insertIndicator = await dragRow(0, 2, 0.95);
  const afterInsert = await order();
  ok('hovering over a boundary shows the insert indicator (line)',
    insertIndicator?.kind === 'drop-before' || insertIndicator?.kind === 'drop-after',
    JSON.stringify(insertIndicator));
  ok('the insert line spans the full row width (not shrunk by the grip)',
    insertIndicator?.lineWidth >= insertIndicator?.rowWidth - 2, JSON.stringify(insertIndicator));
  ok('dropping on a boundary inserts there and the rows passed shift forward by one',
    afterInsert[0] === before[1] && afterInsert[1] === before[2]
    && afterInsert[2] === before[0] && afterInsert[3] === before[3],
    `${JSON.stringify(before)} -> ${JSON.stringify(afterInsert)}`);

  // --- 4. Undo reverts the reorder -----------------------------------------
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  ok('Undo reverts the reorder',
    JSON.stringify(await order()) === JSON.stringify(before),
    JSON.stringify(await order()));
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(300);
  ok('Redo reapplies it', JSON.stringify(await order()) === JSON.stringify(afterInsert));

  // --- 5. Marked rows move together ----------------------------------------
  await page.locator('.pitem').nth(0).locator('.pmark').click();
  await page.locator('.pitem').nth(1).locator('.pmark').click();
  await page.waitForTimeout(150);
  ok('the 2 rows whose selection mark was pressed are marked', await markedCount() === 2);

  const beforeMulti = await order();
  const multiIndicator = await dragRow(0, 3, 0.95);
  const afterMulti = await order();
  ok('moving multiple rows inserts rather than swaps',
    multiIndicator?.kind !== 'drop-swap', JSON.stringify(multiIndicator));
  // Several floating cards would make the result unreadable, so no card when moving rows together
  ok('no lifted card when moving multiple rows together',
    multiIndicator?.hasFloat === false, JSON.stringify(multiIndicator));
  // With no card, color alone requires remembering "which 2", so show numbers
  ok('when moving together, the 2 carried cells show numbers (1, 2)',
    multiIndicator?.carriedNums === '1,2', JSON.stringify(multiIndicator));
  ok('the 2 marked rows move together to the end',
    afterMulti[0] === beforeMulti[2] && afterMulti[1] === beforeMulti[3]
    && afterMulti[2] === beforeMulti[0] && afterMulti[3] === beforeMulti[1],
    `${JSON.stringify(beforeMulti)} -> ${JSON.stringify(afterMulti)}`);
  ok('marks stay on the panels that moved', await markedCount() === 2);
  ok('marks are on the destination rows',
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('.pitem')).map((item, index) =>
        (item.querySelector('.pmark.on') ? index : null)).filter((v) => v !== null).join(',')) === '2,3');

  await page.locator('.pitem').nth(2).locator('.pmark').click();
  await page.locator('.pitem').nth(3).locator('.pmark').click();
  await page.waitForTimeout(150);
  ok('pressing again removes the mark', await markedCount() === 0);

  // --- 6. Panel contents follow the reorder ---------------------------------
  // Zoom, tilt and gray out the first panel, add one annotation, then move it to the end.
  // Also turn on the label (off by default) to check it is on the lifted card while moving.
  const setShowLabel = (on) => page.evaluate((value) => {
    const input = document.getElementById('showLabel');
    input.checked = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, on);
  await setShowLabel(true);
  await page.waitForTimeout(200);
  const canvas0 = page.locator('.pov[data-panel-index="0"] canvas');
  const box0 = await canvas0.boundingBox();
  await canvas0.click({ position: { x: box0.width * 0.28, y: box0.height * 0.72 } });
  await page.waitForTimeout(200);
  for (let i = 0; i < 3; i += 1) await page.locator('.pov[data-panel-index="0"] .pctrl-zoom .pcbtn[data-a="in"]').click();
  for (let i = 0; i < 4; i += 1) await page.locator('.pov[data-panel-index="0"] .pctrl-rot .pcbtn[data-a="cw"]').click();
  await page.locator('.pitem').nth(0).locator('.pmode-opt[data-mode="gray"]').click();
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(300);

  const readPanel = (index) => page.evaluate((i) => {
    const overlay = document.querySelector(`.pov[data-panel-index="${i}"]`);
    const item = document.querySelectorAll('.pitem')[i];
    return {
      zoom: overlay?.querySelector('.pcslider-zoom')?.value ?? null,
      rotation: overlay?.querySelector('.pcslider-rot')?.value ?? null,
      mode: item?.querySelector('.pmode-opt.active')?.dataset.mode ?? null,
      annotations: overlay?.querySelectorAll('.parrow').length ?? 0,
      name: item?.querySelector('.pname')?.textContent?.trim() ?? null,
    };
  }, index);

  const dressed = await readPanel(0);
  ok('before moving, the panel has zoom, tilt, gray and an annotation',
    dressed.zoom !== '1' && dressed.rotation !== '0' && dressed.mode === 'gray' && dressed.annotations === 1,
    JSON.stringify(dressed));

  const beforeCarry = await order();
  const carryIndicator = await dragRow(0, 3, 0.95);
  const afterCarry = await order();
  ok('a panel with modified contents can also be moved to the end',
    afterCarry[3] === beforeCarry[0],
    `${JSON.stringify(beforeCarry)} -> ${JSON.stringify(afterCarry)} / ${JSON.stringify(carryIndicator)}`);
  ok('while moving, the lifted card carries the annotation and label (annotations do not vanish)',
    carryIndicator?.hasFloat && carryIndicator?.floatAnnotations === dressed.annotations && carryIndicator?.floatHasLabel,
    JSON.stringify(carryIndicator));
  const moved = await readPanel(3);
  ok('zoom, tilt, color mode and annotations follow the panel through a reorder',
    moved.name === dressed.name && moved.zoom === dressed.zoom
    && moved.rotation === dressed.rotation && moved.mode === dressed.mode
    && moved.annotations === dressed.annotations,
    `${JSON.stringify(dressed)} -> ${JSON.stringify(moved)}`);
  await setShowLabel(false);
  await page.waitForTimeout(200);

  // --- 7. Existing actions still work --------------------------------------
  await revealList();
  await page.locator('.pitem').nth(1).locator('.pname').click();
  await page.waitForTimeout(200);
  ok('clicking a row still selects the panel',
    await page.locator('.pitem').nth(1).evaluate((el) => el.classList.contains('active')));

  // Grabbing, moving and cancelling does not change the selection (not treated as a click)
  const selectedBefore = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.pitem')).findIndex((el) => el.classList.contains('active')));
  const row0 = await grabPoint(0);
  await page.mouse.move(row0.x, row0.y);
  await page.mouse.down();
  await page.mouse.move(row0.x, row0.y + 20, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(250);
  ok('cancelling a drag with Escape changes neither order nor selection',
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('.pitem')).findIndex((el) => el.classList.contains('active'))) === selectedBefore);

  const beforeDelete = await order();
  await page.locator('.pitem').nth(0).locator('.pdel').click();
  await page.waitForTimeout(250);
  const afterDelete = await order();
  ok('✕ deletes a panel (not broken by drag support)',
    afterDelete[0] === null && afterDelete[1] === beforeDelete[1],
    `${JSON.stringify(beforeDelete)} -> ${JSON.stringify(afterDelete)}`);

  ok('a panel can also be moved to an empty slot',
    await (async () => {
      const before2 = await order();
      await dragRow(1, 0, 0.5);
      const after2 = await order();
      return after2[0] === before2[1] && after2[1] === null;
    })());

  // Empty rows can be grabbed and moved too; otherwise a drag started on an empty panel does nothing.
  // Reorder operates on the slot sequence, so moving an empty row to the top shifts filled ones back by one
  ok('empty rows also have a grip', await page.locator('.pitem.empty .pgrip').count() === 1);
  const beforeEmptyDrag = await order();
  const emptyIndex = beforeEmptyDrag.indexOf(null);
  const emptyDrag = await dragRow(emptyIndex, 0, 0.05);
  const afterEmptyDrag = await order();
  ok('an empty row can be dragged to the top (filled rows shift back by one)',
    emptyIndex === 1 && afterEmptyDrag[0] === null
    && JSON.stringify(afterEmptyDrag.slice(1)) === JSON.stringify(beforeEmptyDrag.filter((name) => name !== null)),
    `${JSON.stringify(beforeEmptyDrag)} -> ${JSON.stringify(afterEmptyDrag)}`);
  ok('grabbing an empty row shows the empty-slot tag and no lifted card',
    emptyDrag.ghostEmpty === true && emptyDrag.hasFloat === false, JSON.stringify(emptyDrag));
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  ok('moving an empty row is also reverted by one Undo',
    JSON.stringify(await order()) === JSON.stringify(beforeEmptyDrag), JSON.stringify(await order()));

  // --- 8. What is held is visible and the preview shows the result ---------
  // A drop target marker alone does not show "what is being carried" or "what will happen";
  // these checks cover that.
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(3).click();
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'ct_dummy_lzw.tif'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);

  const ghostState = () => page.evaluate(() => {
    const ghost = document.querySelector('.pdrag-ghost');
    if (!ghost) return null;
    const rect = ghost.getBoundingClientRect();
    return {
      thumbs: ghost.querySelectorAll('.pdrag-thumb').length,
      count: ghost.querySelector('.pdrag-count')?.textContent || null,
      swap: !!ghost.querySelector('.pdrag-swapmark'),
      // Check that the pictures show which panel is carried and which it will be exchanged with
      images: Array.from(ghost.querySelectorAll('.pdrag-thumb'))
        .map((el) => el.style.backgroundImage.length),
      x: Math.round(rect.left),
      y: Math.round(rect.top),
    };
  });

  // Fingerprint of the cell image. Taking only the start would see just the PNG header (= cell size)
  // and miss swaps that keep the cell size, so hash the whole string.
  const cellFingerprints = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('.pov canvas')).map((c) => {
      const url = c.toDataURL();
      let hash = 0;
      for (let i = 0; i < url.length; i += 1) hash = (hash * 31 + url.charCodeAt(i)) | 0;
      return `${url.length}:${hash}`;
    }));

  // Read the held panel (blue) and the displaced one (orange) separately
  const litCells = () => page.evaluate(() => ({
    carried: Array.from(document.querySelectorAll('.pov-carried')).map((el) => el.dataset.panelIndex).sort().join(','),
    displaced: Array.from(document.querySelectorAll('.pov-displaced')).map((el) => el.dataset.panelIndex).sort().join(','),
  }));

  // The indicator colors are only readable if they match the panel number color.
  // Taking the row number (.pmark) color as truth, compare the preview frame, drag tag and list frame.
  // The list is not rebuilt during a drag, so .pmark order stays in the pre-grab slot order.
  const dragColors = () => page.evaluate(() => {
    const rgb = (value) => {
      const found = String(value).match(/rgba?\(([^)]*)\)/);
      if (!found) return null;
      const [r, g, b] = found[1].split(',').map((part) => parseInt(part, 10));
      return `${r},${g},${b}`;
    };
    const shadow = (selector) => {
      const element = document.querySelector(selector);
      return element ? rgb(getComputedStyle(element).boxShadow) : null;
    };
    return {
      // An unmarked circle is "white with the number color", so read the color from the text color
      letters: Array.from(document.querySelectorAll('.pitem .pmark')).map((el) => rgb(getComputedStyle(el).color)),
      carried: shadow('.pov-carried'),
      displaced: shadow('.pov-displaced'),
      dropSwap: shadow('.pitem.drop-swap'),
      ghostThumbs: Array.from(document.querySelectorAll('.pdrag-ghost .pdrag-thumb'))
        .map((el) => rgb(getComputedStyle(el).borderColor)),
      ghostNumbers: Array.from(document.querySelectorAll('.pdrag-ghost .pdrag-num'))
        .map((el) => el.textContent),
    };
  });

  // State of the lifted panel (the card sliding over the preview).
  // Read positions in screen coordinates (not canvasArea) and check overlap with the destination cell.
  const floatState = () => page.evaluate(() => {
    const float = document.querySelector('.pdrag-float');
    if (!float) return null;
    const rect = float.getBoundingClientRect();
    const lifted = document.querySelector('.pov-carried.pov-lifted');
    const liftedRect = lifted ? lifted.getBoundingClientRect() : null;
    return {
      opacity: parseFloat(getComputedStyle(float).opacity),
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      // The bounding rect includes the 4% lift scale, so compare sizes using the untransformed
      // layout size (offsetWidth / offsetHeight)
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      lw: float.offsetWidth,
      lh: float.offsetHeight,
      // Whether it overlaps the cell directly under the floating card (= the cell whose contents are faded)
      liftedIndex: lifted ? lifted.dataset.panelIndex : null,
      overlapsLifted: !!liftedRect
        && Math.abs(rect.left + rect.width / 2 - (liftedRect.left + liftedRect.width / 2)) < 6
        && Math.abs(rect.top + rect.height / 2 - (liftedRect.top + liftedRect.height / 2)) < 6,
      canvasOpacity: lifted ? parseFloat(getComputedStyle(lifted.querySelector('canvas')).opacity) : null,
    };
  });

  const swappedCells = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('.pov-swapped')).map((el) => el.dataset.panelIndex).sort().join(','));

  const from = await grabPoint(0);
  const target = await page.locator('.pitem').nth(2).boundingBox();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 12, { steps: 4 });
  await page.waitForTimeout(120);
  const ghostA = await ghostState();
  ok('grabbing shows a thumbnail drag tag', ghostA !== null && ghostA.thumbs === 1, JSON.stringify(ghostA));
  // Which panel is held must be visible in the preview even before a drop target is chosen
  const litOnGrab = await litCells();
  ok('on grab, the held panel is marked in the preview',
    litOnGrab.carried === '0' && litOnGrab.displaced === '', JSON.stringify(litOnGrab));
  const colorsOnGrab = await dragColors();
  ok('right after grabbing, the preview indicator has the panel number color',
    colorsOnGrab.carried === colorsOnGrab.letters[0], JSON.stringify(colorsOnGrab));
  ok('the drag tag thumbnail border also has the panel number color',
    colorsOnGrab.ghostThumbs[0] === colorsOnGrab.letters[0], JSON.stringify(colorsOnGrab));
  ok('the drag tag shows the number of the carried panel',
    colorsOnGrab.ghostNumbers.join(',') === '1', JSON.stringify(colorsOnGrab.ghostNumbers));
  const floatOnGrab = await floatState();
  ok('on grab, that panel lifts into a card in the preview',
    floatOnGrab !== null && floatOnGrab.liftedIndex === '0', JSON.stringify(floatOnGrab));
  ok('the lifted card is slightly transparent',
    floatOnGrab !== null && floatOnGrab.opacity > 0.5 && floatOnGrab.opacity < 1,
    String(floatOnGrab?.opacity));
  ok('the cell under the lifted card is faded (looks lifted)',
    floatOnGrab !== null && floatOnGrab.canvasOpacity !== null && floatOnGrab.canvasOpacity < 0.6,
    String(floatOnGrab?.canvasOpacity));
  ok('on grab, the lifted card overlaps its original position',
    floatOnGrab?.overlapsLifted === true, JSON.stringify(floatOnGrab));

  await page.mouse.move(target.x + target.width * 0.5, target.y + target.height * 0.5, { steps: 10 });
  await page.waitForTimeout(200);
  const ghostB = await ghostState();
  ok('the drag tag moves with the cursor', ghostB && ghostB.y > ghostA.y, `${ghostA?.y} -> ${ghostB?.y}`);
  ok('for a swap, the partner thumbnail also appears on the drag tag (⇄)',
    ghostB?.swap === true && ghostB?.thumbs === 2, JSON.stringify(ghostB));
  // The partner is looked up in the pre-grab order. Looking it up in the live preview arrangement would
  // list the carried panel twice, hiding which panel it is exchanged with.
  const ghostPair = await page.evaluate(() => Array.from(
    document.querySelectorAll('.pdrag-ghost .pdrag-thumb')).map((el) => el.style.backgroundImage));
  ok('the 2 thumbnails on the tag (carried panel and swap partner) differ',
    ghostPair.length === 2 && ghostPair[0] !== ghostPair[1] && ghostPair.every(Boolean),
    ghostPair.map((v) => v.length).join(' / '));
  const lit = await litCells();
  ok('in the preview, the held panel is marked at its destination', lit.carried === '2', JSON.stringify(lit));
  ok('in the preview, the displaced panel gets a different indicator', lit.displaced === '0', JSON.stringify(lit));
  // Matching by color alone takes a moment, and the red of number 2 sinks into a black background,
  // so the partner cell shows its number too, and number badges get a white ring + dark shadow to stand out
  const numbersOnSwap = await page.evaluate(() => {
    const displaced = document.querySelector('.pov-displaced .pov-drag-num');
    const floatNum = document.querySelector('.pdrag-float-num');
    const style = floatNum ? getComputedStyle(floatNum) : null;
    return {
      displaced: displaced ? displaced.textContent : null,
      carriedUnderFloat: document.querySelectorAll('.pov-carried .pov-drag-num').length,
      floatBorder: style ? parseFloat(style.borderTopWidth) : null,
      floatShadow: style ? style.boxShadow : null,
    };
  });
  ok('the displaced cell shows its number (3)', numbersOnSwap.displaced === '3', JSON.stringify(numbersOnSwap));
  ok('no number on the cell under a lifted card', numbersOnSwap.carriedUnderFloat === 0, JSON.stringify(numbersOnSwap));
  ok('the card number has a white ring of 2px or more and a shadow, readable on black',
    numbersOnSwap.floatBorder >= 2 && !!numbersOnSwap.floatShadow && numbersOnSwap.floatShadow !== 'none',
    JSON.stringify(numbersOnSwap));
  // In a swap both move, so colors are read as "which number it came from".
  // Number 1 is carried and number 3 is displaced. Both thumbnails on the tag follow the same mapping.
  const colorsOnSwap = await dragColors();
  ok('the destination indicator keeps the color of the carried panel number (1)',
    colorsOnSwap.carried === colorsOnSwap.letters[0], JSON.stringify(colorsOnSwap));
  ok('the displaced indicator has the color of its number (3)',
    colorsOnSwap.displaced === colorsOnSwap.letters[2], JSON.stringify(colorsOnSwap));
  ok('the list swap frame also has the color of the carried panel number (1)',
    colorsOnSwap.dropSwap === colorsOnSwap.letters[0], JSON.stringify(colorsOnSwap));
  ok('the 2 thumbnail borders on the tag have the colors of numbers 1 and 3',
    colorsOnSwap.ghostThumbs[0] === colorsOnSwap.letters[0]
    && colorsOnSwap.ghostThumbs[1] === colorsOnSwap.letters[2], JSON.stringify(colorsOnSwap));
  ok('the drag tag lists the carried and partner numbers',
    colorsOnSwap.ghostNumbers.join(',') === '1,3', JSON.stringify(colorsOnSwap.ghostNumbers));
  // Wait for the slide to finish before reading positions
  await page.waitForTimeout(320);
  const floatOnSwap = await floatState();
  ok('choosing a drop target slides the lifted card to the destination cell',
    floatOnSwap !== null && floatOnSwap.liftedIndex === '2' && floatOnSwap.y > floatOnGrab.y,
    `${floatOnGrab?.y} -> ${floatOnSwap?.y}`);
  ok('after sliding, the card exactly overlaps the destination cell',
    floatOnSwap?.overlapsLifted === true, JSON.stringify(floatOnSwap));

  // The preview is already swapped before release (compare .pov contents)
  const previewDuring = await cellFingerprints();
  await page.mouse.up();
  await page.waitForTimeout(300);
  const previewAfter = await cellFingerprints();
  ok('the preview seen before release matches the result after release',
    JSON.stringify(previewDuring) === JSON.stringify(previewAfter),
    `${JSON.stringify(previewDuring)} / ${JSON.stringify(previewAfter)}`);
  ok('the drag tag disappears on release', await ghostState() === null);
  ok('the lifted card disappears on release', await floatState() === null);
  ok('the cell number markers disappear on release', await page.locator('.pov-drag-num').count() === 0);
  // The 2 swapped cells flash together for a short while after release
  ok('on release, the 2 swapped cells flash', await swappedCells() === '0,2', await swappedCells());
  await page.waitForTimeout(2200);
  ok('the swap flash fades after a while', await swappedCells() === '', await swappedCells());
  const litAfter = await litCells();
  ok('preview highlights are cleared on release', litAfter.carried === '' && litAfter.displaced === '');

  // --- 9. Reorder across cells of different sizes --------------------------
  // In layouts with unequal cells, such as 3L (1 tall on the left + 2 on the right),
  // the way an image fits changes at its new place. Check that the live preview shows this and that
  // cancelling restores the original.
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(2).click();
  await page.waitForTimeout(200);
  await page.locator('.lay-btn').nth(2).click();
  await page.waitForTimeout(200);
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);

  const cellSizes = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('.pov')).map((el) =>
      `${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`));
  const sizes = await cellSizes();
  ok('3L has cells of different sizes', new Set(sizes).size > 1, JSON.stringify(sizes));

  // Check that cancel restores the original, including panel offsets (ox / oy)
  const geomBefore = await cellFingerprints();

  const g0 = await grabPoint(0);
  const t1 = await page.locator('.pitem').nth(1).boundingBox();
  await page.mouse.move(g0.x, g0.y);
  await page.mouse.down();
  await page.mouse.move(g0.x, g0.y + 12, { steps: 4 });
  await page.mouse.move(t1.x + t1.width * 0.5, t1.y + t1.height * 0.5, { steps: 10 });
  await page.waitForTimeout(250);
  // The card is redrawn at the destination size, not stretched (so a stretched copy does not look
  // doubled over the cell below). Compare sizes after the slide finishes
  await page.waitForTimeout(320);
  const float3L = await floatState();
  const cell3L = await page.evaluate(() => {
    const cell = document.querySelector('.pov-carried');
    if (!cell) return null;
    const rect = cell.getBoundingClientRect();
    return { w: Math.round(rect.width), h: Math.round(rect.height) };
  });
  ok('carried to a cell of another size, the lifted card takes the destination size',
    !!float3L && !!cell3L && Math.abs(float3L.lw - cell3L.w) < 6 && Math.abs(float3L.lh - cell3L.h) < 6,
    `${JSON.stringify(float3L)} / ${JSON.stringify(cell3L)}`);

  const geomDuring = await cellFingerprints();
  ok('carried to a cell of another size, the live preview already shows the new fit',
    JSON.stringify(geomDuring) !== JSON.stringify(geomBefore));

  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(300);
  const geomAfter = await cellFingerprints();
  ok('cancel restores the original even across cells of different sizes',
    JSON.stringify(geomAfter) === JSON.stringify(geomBefore));

  // --- 10. Pressing Undo during a drag breaks nothing -----------------------
  // If state.panels is replaced wholesale during the live preview, the restore target points to stale
  // objects. Reorder once first, then press Undo during the next drag.
  // Expected: "the drag is cancelled and only the previous reorder is undone by one step".
  const undoBase = await order();
  await dragRow(0, 1, 0.5);
  const undoAfterMove = await order();
  ok('reordered once in preparation for the Undo check',
    JSON.stringify(undoAfterMove) !== JSON.stringify(undoBase), JSON.stringify(undoAfterMove));

  const gu = await grabPoint(0);
  const tu = await page.locator('.pitem').nth(2).boundingBox();
  await page.mouse.move(gu.x, gu.y);
  await page.mouse.down();
  await page.mouse.move(gu.x, gu.y + 12, { steps: 4 });
  await page.mouse.move(tu.x + tu.width * 0.5, tu.y + tu.height * 0.5, { steps: 8 });
  await page.waitForTimeout(200);
  await page.keyboard.press('Meta+z');
  await page.mouse.up();
  await page.waitForTimeout(350);
  ok('Undo during a drag cancels the drag and reverts only the previous reorder',
    JSON.stringify(await order()) === JSON.stringify(undoBase),
    `${JSON.stringify(undoBase)} -> ${JSON.stringify(await order())}`);
  const litUndo = await litCells();
  ok('Undo during a drag leaves no drag tag or preview highlight',
    await ghostState() === null && litUndo.carried === '' && litUndo.displaced === '');
  // The lifted card and the fading of the cell below must not remain either
  const leftoverFloat = await page.evaluate(() => ({
    float: document.querySelectorAll('.pdrag-float').length,
    lifted: document.querySelectorAll('.pov-lifted').length,
  }));
  ok('Undo during a drag leaves no lifted card or faded cell',
    leftoverFloat.float === 0 && leftoverFloat.lifted === 0, JSON.stringify(leftoverFloat));

  // --- 11. The panel list is not covered by other sections ------------------
  // Regression test for "after repeated swaps it stops responding at some point".
  // The cause was not reordering: the export card, `position:sticky`, floated over the scroll area
  // and overlapped panel list rows. A covered row responds to nothing: not grabbing,
  // nor ↺ / ✕ / Gray / Color / row click (visible but not clickable).
  // The shorter the window, the larger the covered area, so check at small heights.
  const coveredRows = () => page.evaluate(() => {
    const scroller = document.querySelector('.sb-scroll');
    const scrollerRect = scroller.getBoundingClientRect();
    return Array.from(document.querySelectorAll('.pitem')).map((row, index) => {
      const rect = row.getBoundingClientRect();
      const centerY = rect.y + rect.height / 2;
      // Rows cut off at an edge are not judged; only visible rows are checked
      if (centerY < scrollerRect.top + 2 || centerY > scrollerRect.bottom - 2) return null;
      return row.contains(document.elementFromPoint(rect.x + 30, centerY)) ? null : index;
    }).filter((value) => value !== null);
  });

  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(5).click();
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'ct_dummy_lzw.tif'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);

  for (const height of [800, 900, 1100]) {
    await page.setViewportSize({ width: 1440, height });
    await page.waitForTimeout(250);
    const positions = await page.evaluate(() => {
      const scroller = document.querySelector('.sb-scroll');
      const max = scroller.scrollHeight - scroller.clientHeight;
      return [0, Math.round(max / 2), max];
    });
    const covered = [];
    for (const top of positions) {
      await page.evaluate((value) => { document.querySelector('.sb-scroll').scrollTop = value; }, top);
      await page.waitForTimeout(120);
      const rows = await coveredRows();
      if (rows.length) covered.push(`scrollTop=${top}: ${rows.join(',')}`);
    }
    ok(`window height ${height}: visible panel rows are not covered by other sections`,
      covered.length === 0, covered.join(' / '));
    ok(`window height ${height}: the export buttons are in the header and always visible`,
      await page.evaluate(() => {
        const header = document.querySelector('.hdr').getBoundingClientRect();
        return ['copyBtn', 'exportBtn'].every((id) => {
          const rect = document.getElementById(id).getBoundingClientRect();
          return rect.top >= header.top && rect.bottom <= header.bottom
            && rect.right <= window.innerWidth && rect.left >= 0;
        });
      }));
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForTimeout(200);

  // --- 12. Row contents stay inside the frame and align across rows --------
  // Regression test for "the delete ✕ sticks out". The cause was laying out the Gray/Color toggle,
  // ↺ and ✕ on one line, which did not fit the info column and overflowed to the right.
  // Also checks that positions do not vary from row to row (left/right alignment of number chip and ✕).
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator('.cnt-btn').nth(3).click();
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'ct_dummy_lzw.tif'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await revealList();

  const rowBoxes = () => page.evaluate(() => Array.from(document.querySelectorAll('.pitem')).map((row) => {
    const cs = getComputedStyle(row);
    const rect = row.getBoundingClientRect();
    const inner = {
      left: rect.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth),
      right: rect.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth),
    };
    const box = (sel) => {
      const el = row.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) };
    };
    const mark = row.querySelector('.pmark');
    return {
      innerLeft: Math.round(inner.left),
      innerRight: Math.round(inner.right),
      del: box('.pdel'),
      rst: box('.prst'),
      toggle: box('.pmode-toggle'),
      mark: box('.pmark'),
      markText: mark ? mark.textContent.trim() : null,
      strayChip: row.querySelectorAll('.pslot').length,
      thumb: box('.pthumb'),
      name: box('.pname'),
    };
  }));

  const boxes = await rowBoxes();
  const overflowing = boxes
    .map((row, index) => ((row.del && row.del.r > row.innerRight + 1) ? index : null))
    .filter((v) => v !== null);
  ok('the delete ✕ does not stick out of the row frame', overflowing.length === 0,
    JSON.stringify(boxes.map((r) => ({ del: r.del?.r, inner: r.innerRight }))));
  ok('↺ and Gray / Color also fit inside the row frame',
    boxes.every((r) => r.rst && r.rst.r <= r.innerRight + 1 && r.toggle && r.toggle.r <= r.innerRight + 1),
    JSON.stringify(boxes.map((r) => ({ rst: r.rst?.r, toggle: r.toggle?.r, inner: r.innerRight }))));
  ok('✕ aligns on all rows regardless of file name length',
    new Set(boxes.map((r) => r.del?.r)).size === 1, JSON.stringify(boxes.map((r) => r.del?.r)));
  ok('↺ and ✕ are squares of the same size',
    boxes.every((r) => r.rst && r.del && r.rst.w === r.del.w && r.rst.w === r.rst.h && r.del.w === r.del.h),
    JSON.stringify(boxes.map((r) => ({ rst: [r.rst?.w, r.rst?.h], del: [r.del?.w, r.del?.h] }))));
  // The number goes inside the circle at the row start (the circle doubles as the reorder selection mark).
  // Separate elements would put two markers "pointing at that panel" side by side.
  ok('the number is inside the row-start circle and does not overlap the thumbnail',
    boxes.every((r, index) => r.markText === String(index + 1) && r.strayChip === 0),
    JSON.stringify(boxes.map((r) => ({ mark: r.markText, stray: r.strayChip }))));
  ok('the row-start circle is a true circle with the same position and size on all rows',
    new Set(boxes.map((r) => r.mark?.l)).size === 1
    && boxes.every((r) => r.mark && r.mark.w === r.mark.h),
    JSON.stringify(boxes.map((r) => r.mark)));
  // With the number off the thumbnail, the thumbnail can be larger
  ok('the thumbnail is larger than 26px',
    boxes.every((r) => r.thumb && r.thumb.w >= 30 && r.thumb.w === r.thumb.h),
    JSON.stringify(boxes.map((r) => r.thumb)));
  ok('the file name gets wider by the room the number badge freed',
    boxes.every((r) => r.name && r.name.w >= 88), JSON.stringify(boxes.map((r) => r.name?.w)));

  // Number positions also align for empty slots (shown as a disabled circle)
  await page.locator('.cnt-btn').nth(4).click();
  await page.waitForTimeout(250);
  await revealList();
  const withEmpty = await rowBoxes();
  ok('empty slots also show an aligned number circle',
    withEmpty.length === 5 && withEmpty[4].markText === '5'
    && new Set(withEmpty.map((r) => r.mark?.l)).size === 1,
    JSON.stringify(withEmpty.map((r) => ({ mark: r.markText, l: r.mark?.l }))));

  // --- 13. Button to restore the original order ----------------------------
  // The button returns the panel arrangement to its initial state in one click. It restores **only the
  // order**; by design zoom, position, tilt, display mode and annotations stay with their panels.
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(3).click();
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'tilt_marker.png'),
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'ct_dummy_lzw.tif'),
  ]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await revealList();

  const resetOrderBtn = () => page.evaluate(() => {
    const button = document.getElementById('resetOrderBtn');
    return {
      disabled: button.disabled,
      visible: getComputedStyle(button).display !== 'none',
      text: button.textContent.trim(),
    };
  });
  // Marker to check that the fit (zoom, tilt) is not reverted along with the order
  const panelShape = (name) => page.evaluate((target) => {
    const panel = state.panels.find((entry) => entry && entry.name === target);
    return panel ? { scale: Math.round(panel.scale * 1000) / 1000, rotation: panel.rotation } : null;
  }, name);

  ok('right after loading there is nothing to restore, so it is disabled',
    (await resetOrderBtn()).disabled === true && (await resetOrderBtn()).visible === true,
    JSON.stringify(await resetOrderBtn()));

  // Add zoom and tilt to the 2nd panel, then move it
  await page.locator('.pitem').nth(1).click();
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const panel = state.panels[1];
    panel.scale = 2.4;
    panel.rotation = 12;
    buildFigure();
    commitHistory();
  });
  await page.waitForTimeout(250);
  const shapeBefore = await panelShape('ct_dummy.png');

  const beforeReset = await order();
  await dragRow(1, 3, 0.5);
  const swapped = await order();
  ok('the order is changed before restoring', JSON.stringify(swapped) !== JSON.stringify(beforeReset),
    `${JSON.stringify(beforeReset)} -> ${JSON.stringify(swapped)}`);
  ok('changing the order enables the restore button',
    (await resetOrderBtn()).disabled === false, JSON.stringify(await resetOrderBtn()));

  await page.locator('#resetOrderBtn').click();
  await page.waitForTimeout(350);
  ok('pressing it restores the loaded order',
    JSON.stringify(await order()) === JSON.stringify(beforeReset), JSON.stringify(await order()));
  ok('after restoring it is disabled again',
    (await resetOrderBtn()).disabled === true, JSON.stringify(await resetOrderBtn()));
  ok('only the order is restored; zoom and tilt stay with the panel',
    JSON.stringify(await panelShape('ct_dummy.png')) === JSON.stringify(shapeBefore),
    `${JSON.stringify(shapeBefore)} -> ${JSON.stringify(await panelShape('ct_dummy.png'))}`);

  await page.locator('#undoBtn').click();
  await page.waitForTimeout(350);
  ok('one Undo returns to the order before restoring',
    JSON.stringify(await order()) === JSON.stringify(swapped), JSON.stringify(await order()));
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(350);
  ok('Redo reapplies the restore', JSON.stringify(await order()) === JSON.stringify(beforeReset));

  // Loading only into slots 1 and 4 makes that "the initial order". The button must not be enabled
  // just because empty slots could be pushed to the end; this already is the initial state
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(300);
  await page.locator('.cnt-btn').nth(3).click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'tilt_marker.png')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await revealList();
  // An empty row is selected on the 1st click and opens the file picker on the 2nd (same #fileInput, with a replace target)
  await page.locator('.pitem').nth(3).click();
  await page.waitForTimeout(150);
  await page.locator('.pitem').nth(3).click();
  await page.waitForTimeout(150);
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy.png')]);
  await page.waitForTimeout(500);
  const gapped = await order();
  ok('loading only into 1 and 4 is the initial order, so restore is disabled',
    gapped[0] === 'tilt_marker.png' && gapped[1] === null && gapped[2] === null && gapped[3] === 'ct_dummy.png'
    && (await resetOrderBtn()).disabled === true,
    `${JSON.stringify(gapped)} / ${JSON.stringify(await resetOrderBtn())}`);
  await dragRow(3, 1, 0.5);
  ok('moving 4 to 2 enables it',
    JSON.stringify(await order()) === JSON.stringify(['tilt_marker.png', 'ct_dummy.png', null, null])
    && (await resetOrderBtn()).disabled === false,
    `${JSON.stringify(await order())} / ${JSON.stringify(await resetOrderBtn())}`);
  await page.locator('#resetOrderBtn').click();
  await page.waitForTimeout(350);
  ok('pressing it returns to 4 and the empty slots go back too',
    JSON.stringify(await order()) === JSON.stringify(gapped) && (await resetOrderBtn()).disabled === true,
    `${JSON.stringify(await order())} / ${JSON.stringify(await resetOrderBtn())}`);
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(350);
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(350);
  ok('loaded positions are remembered after Undo -> Redo (kept in the snapshot)',
    JSON.stringify(await order()) === JSON.stringify(gapped) && (await resetOrderBtn()).disabled === true,
    `${JSON.stringify(await order())} / ${JSON.stringify(await resetOrderBtn())}`);

  // With a single panel there is nowhere to move, so the button is hidden along with the hint
  await page.locator('.cnt-btn').nth(0).click();
  await page.waitForTimeout(300);
  ok('the restore button is hidden when there is only 1 panel',
    (await resetOrderBtn()).visible === false, JSON.stringify(await resetOrderBtn()));

  // --- Grabbing right after pressing a mark: one Undo still returns to before the move --------
  // Every release schedules a deferred history commit 220ms later. Pressing a mark circle and grabbing
  // right away let it fire during the drag and record the live preview order as a step
  // (the first Undo stopped at an intermediate order never shown on screen).
  // With a pause the commit fires first and it does not reproduce, so continue here without waiting.
  await page.locator('#resetBtn').click();
  await page.locator('.cnt-btn').nth(3).click();
  await page.waitForTimeout(300);
  await page.setInputFiles('#fileInput', [
    path.join(FX, 'ct_dummy.png'),
    path.join(FX, 'ct_dummy_lzw.tif'),
    path.join(FX, 'endo_dummy.jpg'),
    path.join(FX, 'tilt_marker.png'),
  ]);
  await page.waitForFunction(() => document.querySelectorAll('.pitem:not(.empty)').length === 4, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await revealList();
  const quickFrom = await page.locator('.pitem').nth(0).locator('.pthumb').boundingBox();
  const quickTo = await page.locator('.pitem').nth(3).boundingBox();
  const beforeQuick = await order();
  await page.locator('.pitem').nth(0).locator('.pmark').click();
  await page.locator('.pitem').nth(1).locator('.pmark').click();
  await page.mouse.move(quickFrom.x + quickFrom.width / 2, quickFrom.y + quickFrom.height / 2);
  await page.mouse.down();
  await page.mouse.move(quickFrom.x + quickFrom.width / 2, quickFrom.y + quickFrom.height / 2 + 12, { steps: 4 });
  await page.mouse.move(quickTo.x + quickTo.width * 0.5, quickTo.y + quickTo.height * 0.95, { steps: 10 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const afterQuick = await order();
  ok('grabbing right after pressing marks still moves the 2 rows together to the end',
    JSON.stringify(afterQuick) === JSON.stringify([beforeQuick[2], beforeQuick[3], beforeQuick[0], beforeQuick[1]]),
    `${JSON.stringify(beforeQuick)} -> ${JSON.stringify(afterQuick)}`);
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(300);
  const quickUndo = await order();
  ok('that quick reorder is also reverted by one Undo (no stop at an intermediate order)',
    JSON.stringify(quickUndo) === JSON.stringify(beforeQuick),
    `undo -> ${JSON.stringify(quickUndo)}`);
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(300);
  const quickRedo = await order();
  ok('one Redo returns to the moved state',
    JSON.stringify(quickRedo) === JSON.stringify(afterQuick),
    `redo -> ${JSON.stringify(quickRedo)}`);

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'panel_reorder_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
