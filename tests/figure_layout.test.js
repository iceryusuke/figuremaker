const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/figure_layout.js');

const { getLayouts, calculatePxFromMm, getFigureMetrics, getCellRect } = window.FigureLayout;

test('getLayouts returns the layouts registered for the given count', () => {
  const four = getLayouts(4);
  assert.equal(four.length, 5);
  assert.deepEqual(four.map((layout) => layout.id), ['4g', '4h', '4v', '4g34', '4h34']);
});

test('getLayouts covers every count from 1 to 9 with cells matching the count', () => {
  for (let count = 1; count <= 9; count += 1) {
    const layouts = getLayouts(count);
    assert.ok(layouts.length > 0, `count ${count} has layouts`);
    // 1 image returns the same array as fallback, so only 2+ are checked as "registered, not the fallback"
    if (count > 1) assert.notEqual(layouts, getLayouts(99), `count ${count} is registered, not the fallback`);
    layouts.forEach((layout) => {
      assert.equal(layout.cells.length, count, `${layout.id} has ${count} cells`);
      layout.cells.forEach(([c1, r1, c2, r2]) => {
        assert.ok(c1 >= 0 && r1 >= 0 && c2 <= layout.cols && r2 <= layout.rows, `${layout.id} cell inside grid`);
      });
    });
  }
});

test('getLayouts falls back to the single-panel layouts when the count is unknown', () => {
  const fallback = getLayouts(99);
  assert.equal(fallback, getLayouts(1));
});

test('calculatePxFromMm converts millimeters to pixels at the given dpi', () => {
  assert.equal(calculatePxFromMm(25.4, 300), 300);
  assert.equal(calculatePxFromMm(0, 300), 0);
  assert.equal(calculatePxFromMm(50.8, 150), 300);
});

test('getFigureMetrics derives cell size from output width and gap', () => {
  const layout = getLayouts(4)[0];
  const metrics = getFigureMetrics({
    layout,
    outputWidth: 1000,
    gap: 10,
    backgroundColor: '#000000',
  });
  assert.equal(metrics.cellWidth, Math.floor((1000 - 10 * 3) / 2));
  assert.equal(metrics.cellHeight, metrics.cellWidth);
  assert.equal(metrics.totalWidth, 1000);
  assert.equal(metrics.backgroundColor, '#000000');
});

test('getFigureMetrics honors a fixed figureAspectRatio when present', () => {
  const layout = getLayouts(1).find((entry) => entry.id === '1w');
  const metrics = getFigureMetrics({
    layout,
    outputWidth: 1200,
    gap: 0,
    backgroundColor: '#ffffff',
  });
  assert.equal(metrics.totalHeight, Math.round(1200 / (4 / 3)));
});

test('the 2h34 layout keeps each cell at 3:4 regardless of the gap', () => {
  const layout = getLayouts(2).find((entry) => entry.id === '2h34');

  [0, 10, 40].forEach((gap) => {
    const metrics = getFigureMetrics({
      layout,
      outputWidth: 1200,
      gap,
      backgroundColor: '#000000',
    });
    assert.ok(Math.abs(metrics.cellHeight / metrics.cellWidth - 4 / 3) < 0.01);
  });
});

test('getCellRect projects a cell into pixel coordinates at the given scale', () => {
  const layout = getLayouts(2)[0];
  const metrics = getFigureMetrics({
    layout,
    outputWidth: 200,
    gap: 10,
    backgroundColor: '#000000',
  });
  const rect = getCellRect(layout.cells[1], 0.5, metrics);
  assert.equal(rect.x, 10 + metrics.cellWidth + 10);
  assert.equal(rect.y, 10);
  assert.equal(rect.width, metrics.cellWidth);
  assert.equal(rect.displayWidth, Math.round(metrics.cellWidth * 0.5));
});

test('the 6b layout has four squares on top and two double-width cells below', () => {
  const layout = getLayouts(6).find((entry) => entry.id === '6b');
  const metrics = getFigureMetrics({
    layout,
    outputWidth: 1000,
    gap: 10,
    backgroundColor: '#000000',
  });
  const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));

  assert.equal(layout.cells.length, 6);
  rects.slice(0, 4).forEach((rect) => assert.equal(rect.width, rect.height));
  rects.slice(4).forEach((rect) => {
    assert.equal(rect.height, metrics.cellHeight);
    assert.equal(rect.width, metrics.cellWidth * 2 + 10);
  });
  assert.equal(rects[4].x, rects[0].x);
  assert.equal(rects[5].x, rects[2].x);
  assert.equal(rects[4].x + rects[4].width, rects[1].x + rects[1].width);
  assert.equal(rects[5].x + rects[5].width, rects[3].x + rects[3].width);
});

// Variant with a 4:3 wide cell. Half-cell steps shift the ratio by the gap (1.34 / 1.59 at 1000 px, gap 10)
test('the 6b43 / 6c43 layouts keep four squares and make the wide cells about 4:3 with the figure near the golden ratio', () => {
  ['6b43', '6c43'].forEach((id) => {
    const layout = getLayouts(6).find((entry) => entry.id === id);
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    const squares = rects.filter((rect) => rect.width === rect.height);
    const wide = rects.filter((rect) => rect.width !== rect.height);

    assert.equal(layout.cells.length, 6);
    assert.equal(squares.length, 4);
    assert.equal(wide.length, 2);
    wide.forEach((rect) => {
      const ratio = rect.width / rect.height;
      assert.ok(ratio > 1.3 && ratio < 1.36, `${id} wide cell ratio ${ratio}`);
      assert.equal(rect.width, squares[0].width * 2 + 10);
    });
    assert.ok(Number.isInteger(metrics.totalHeight), `${id} totalHeight ${metrics.totalHeight}`);
    const figureRatio = metrics.totalWidth / metrics.totalHeight;
    assert.ok(figureRatio > 1.55 && figureRatio < 1.62, `${id} figure ratio ${figureRatio}`);
    // Only the 4 square panels are synced
    assert.deepEqual(layout.cells.map((cell) => window.FigureLayout.isSingleCell(cell, layout)), rects.map((rect) => rect.width === rect.height));
  });
});

test('the 6c layout has two double-width cells on top and four squares below', () => {
  const layout = getLayouts(6).find((entry) => entry.id === '6c');
  const metrics = getFigureMetrics({
    layout,
    outputWidth: 1000,
    gap: 10,
    backgroundColor: '#000000',
  });
  const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));

  assert.equal(layout.cells.length, 6);
  rects.slice(0, 2).forEach((rect) => {
    assert.equal(rect.height, metrics.cellHeight);
    assert.equal(rect.width, metrics.cellWidth * 2 + 10);
  });
  rects.slice(2).forEach((rect) => assert.equal(rect.width, rect.height));
  assert.equal(rects[0].x, rects[2].x);
  assert.equal(rects[1].x, rects[4].x);
  assert.equal(rects[0].x + rects[0].width, rects[3].x + rects[3].width);
  assert.equal(rects[1].x + rects[1].width, rects[5].x + rects[5].width);
});

test('cellAspectRatio layouts keep each cell at 3:4 regardless of the gap and derive the height from it', () => {
  ['4g34', '4h34'].forEach((id) => {
    const layout = getLayouts(4).find((entry) => entry.id === id);
    [0, 10, 40].forEach((gap) => {
      const metrics = getFigureMetrics({ layout, outputWidth: 1200, gap, backgroundColor: '#000000' });
      // Height is rounded to pixels, so the ratio is off by less than 1 px (= within 0.005)
      assert.ok(Math.abs(metrics.cellWidth / metrics.cellHeight - 3 / 4) < 0.005, `${id} gap ${gap}`);
      assert.ok(Number.isInteger(metrics.cellHeight), `${id} integer cell height`);
      assert.equal(metrics.totalHeight, gap * (layout.rows + 1) + metrics.cellHeight * layout.rows);
      assert.equal(metrics.totalWidth, 1200);
    });
  });
});

test('layouts without cellAspectRatio still get square cells (unchanged behavior)', () => {
  const layout = getLayouts(4).find((entry) => entry.id === '4g');
  const metrics = getFigureMetrics({ layout, outputWidth: 1004, gap: 6, backgroundColor: '#000000' });
  assert.equal(metrics.cellWidth, Math.floor((1004 - 6 * 3) / 2));
  assert.equal(metrics.cellHeight, metrics.cellWidth);
});

test('the 7a / 7b layouts have seven equal squares with the shorter row centered', () => {
  const fourAcross = getLayouts(4).find((entry) => entry.id === '4h');
  ['7a', '7b'].forEach((id) => {
    const layout = getLayouts(7).find((entry) => entry.id === id);
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    const reference = getFigureMetrics({ layout: fourAcross, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });

    assert.equal(rects.length, 7);
    rects.forEach((rect) => {
      assert.equal(rect.width, rect.height, `${id} square`);
      // A single square is as large as in the layout with 4 across the same width (half-cells don't change it)
      assert.equal(rect.width, reference.cellWidth, `${id} same size as 4 in a row`);
    });
    const threeRow = id === '7a' ? rects.slice(4) : rects.slice(0, 3);
    const fourRow = id === '7a' ? rects.slice(0, 4) : rects.slice(3);
    const leftMargin = threeRow[0].x;
    const rightMargin = fourRow[3].x + fourRow[3].width - (threeRow[2].x + threeRow[2].width);
    assert.equal(leftMargin - fourRow[0].x, rightMargin, `${id} centered`);
    assert.ok(Math.abs(threeRow[1].x - (threeRow[0].x + threeRow[0].width + 10)) < 1e-9, `${id} gap kept in the short row`);
  });
});

// Variant with 4 squares on top and 3 equal parts below, making the whole close to the golden ratio
test('the 7c layout keeps four squares on top, splits the bottom into three equal cells, and is near the golden ratio', () => {
  const layout = getLayouts(7).find((entry) => entry.id === '7c');
  [0, 10, 30].forEach((gap) => {
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    const top = rects.slice(0, 4);
    const bottom = rects.slice(4);

    top.forEach((rect) => assert.ok(Math.abs(rect.width - rect.height) < 1e-9, `gap ${gap} square`));
    bottom.forEach((rect) => {
      assert.ok(Math.abs(rect.width - bottom[0].width) < 1e-9, `gap ${gap} equal bottom widths`);
      assert.ok(Math.abs(rect.y - (top[0].y + top[0].height + gap)) < 1e-9, `gap ${gap} one gap between rows`);
    });
    // Left and right edges line up with the top row
    assert.ok(Math.abs(bottom[0].x - top[0].x) < 1e-9);
    assert.ok(Math.abs(bottom[2].x + bottom[2].width - (top[3].x + top[3].width)) < 1e-9);
    assert.ok(Number.isInteger(metrics.totalHeight));
    const figureRatio = metrics.totalWidth / metrics.totalHeight;
    assert.ok(figureRatio > 1.55 && figureRatio < 1.65, `gap ${gap} figure ratio ${figureRatio}`);
    // Only the 4 square panels are synced
    assert.deepEqual(layout.cells.map((cell) => window.FigureLayout.isSingleCell(cell, layout)), [true, true, true, true, false, false, false]);
  });
});

// Variant with a 4:3 wide bottom row. The whole is 2:1.
// Gaps also sit between grid cells, so a wider gap makes the bottom row wider (1.38 at 1000 px, gap 30)
test('the 7d layout keeps four squares on top and makes the three bottom cells about 4:3', () => {
  const layout = getLayouts(7).find((entry) => entry.id === '7d');
  [0, 10, 30].forEach((gap) => {
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    const top = rects.slice(0, 4);
    const bottom = rects.slice(4);

    top.forEach((rect) => assert.ok(Math.abs(rect.width - rect.height) < 1e-9, `gap ${gap} square`));
    bottom.forEach((rect) => {
      const ratio = rect.width / rect.height;
      assert.ok(ratio > 1.33 - 1e-9 && ratio < 1.39, `gap ${gap} bottom ratio ${ratio}`);
      assert.ok(Math.abs(rect.y - (top[0].y + top[0].height + gap)) < 1e-9, `gap ${gap} one gap between rows`);
    });
    assert.ok(Math.abs(bottom[0].x - top[0].x) < 1e-9);
    assert.ok(Math.abs(bottom[2].x + bottom[2].width - (top[3].x + top[3].width)) < 1e-9);
    assert.ok(Number.isInteger(metrics.totalHeight));
    assert.deepEqual(layout.cells.map((cell) => window.FigureLayout.isSingleCell(cell, layout)), [true, true, true, true, false, false, false]);
  });
});

test('the 5-panel layouts keep the two key-image forms and add five equal squares', () => {
  assert.deepEqual(getLayouts(5).map((layout) => layout.id), ['5a', '5b', '5h', '5c', '5d']);
  const threeAcross = getLayouts(3).find((entry) => entry.id === '3h');
  const reference = getFigureMetrics({ layout: threeAcross, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
  ['5c', '5d'].forEach((id) => {
    const layout = getLayouts(5).find((entry) => entry.id === id);
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    rects.forEach((rect) => {
      assert.equal(rect.width, rect.height, `${id} square`);
      // A single square is as large as in "3 in a row" across the same width
      assert.equal(rect.width, reference.cellWidth, `${id} same size as 3 in a row`);
    });
    const twoRow = id === '5c' ? rects.slice(0, 2) : rects.slice(3);
    const threeRow = id === '5c' ? rects.slice(2) : rects.slice(0, 3);
    const leftMargin = twoRow[0].x - threeRow[0].x;
    const rightMargin = threeRow[2].x + threeRow[2].width - (twoRow[1].x + twoRow[1].width);
    assert.equal(leftMargin, rightMargin, `${id} centered`);
    assert.ok(layout.cells.every((cell) => window.FigureLayout.isSingleCell(cell, layout)), `${id} all cells sync`);
  });
  const fiveAcross = getLayouts(5).find((entry) => entry.id === '5h');
  const metrics = getFigureMetrics({ layout: fiveAcross, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
  assert.equal(metrics.cellWidth, metrics.cellHeight);
  assert.equal(fiveAcross.cells.length, 5);
});

test('the 8g / 8a layouts are plain grids of eight squares', () => {
  const eightG = getLayouts(8).find((entry) => entry.id === '8g');
  const eightA = getLayouts(8).find((entry) => entry.id === '8a');
  assert.deepEqual([eightG.cols, eightG.rows], [4, 2]);
  assert.deepEqual([eightA.cols, eightA.rows], [2, 4]);
  [eightG, eightA].forEach((layout) => {
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
    layout.cells.map((cell) => getCellRect(cell, 1, metrics)).forEach((rect) => assert.equal(rect.width, rect.height));
  });
});

// 4 squares on top + 2 wide in the middle (2:1) + 2 wide at the bottom (3:2).
test('the 8t layout keeps four squares on top, two 2:1 cells in the middle, and two 3:2 cells at the bottom', () => {
  const layout = getLayouts(8).find((entry) => entry.id === '8t');
  // Pin the order (the first is the default; 8g stays)
  assert.deepEqual(getLayouts(8).map((entry) => entry.id), ['8g', '8a', '8t']);
  [0, 10, 30].forEach((gap) => {
    const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap, backgroundColor: '#000000' });
    const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
    const top = rects.slice(0, 4);
    const middle = rects.slice(4, 6);
    const bottom = rects.slice(6);
    top.forEach((rect) => assert.ok(Math.abs(rect.width - rect.height) < 1e-9, `gap ${gap} square`));
    // The middle row is as tall as a top square and as wide as 2 squares + gap
    middle.forEach((rect) => {
      assert.ok(Math.abs(rect.height - top[0].height) < 1e-9, `gap ${gap} middle height`);
      assert.ok(Math.abs(rect.width - (2 * top[0].width + gap)) < 1e-9, `gap ${gap} middle width`);
      assert.ok(Math.abs(rect.y - (top[0].y + top[0].height + gap)) < 1e-9, `gap ${gap} one gap between rows`);
    });
    // In both middle and bottom rows the 2 panels have equal width and height, exactly 1 gap apart
    [middle, bottom].forEach(([left, right]) => {
      assert.ok(Math.abs(left.width - right.width) < 1e-9, `gap ${gap} equal widths`);
      assert.ok(Math.abs(left.height - right.height) < 1e-9, `gap ${gap} equal heights`);
      assert.ok(Math.abs(right.x - (left.x + left.width) - gap) < 1e-9, `gap ${gap} one gap between columns`);
    });
    bottom.forEach((rect) => {
      const ratio = rect.width / rect.height;
      assert.ok(ratio > 1.45 && ratio < 1.6, `gap ${gap} bottom ratio ${ratio}`);
      assert.ok(Math.abs(rect.y - (middle[0].y + middle[0].height + gap)) < 1e-9, `gap ${gap} one gap between rows`);
    });
    // Left and right edges line up across all 3 rows
    [middle[0], bottom[0]].forEach((rect) => assert.ok(Math.abs(rect.x - top[0].x) < 1e-9));
    [middle[1], bottom[1]].forEach((rect) => assert.ok(Math.abs(rect.x + rect.width - (top[3].x + top[3].width)) < 1e-9));
    assert.ok(Number.isInteger(metrics.totalHeight));
    // Only the 4 square panels are synced
    assert.deepEqual(layout.cells.map((cell) => window.FigureLayout.isSingleCell(cell, layout)), [true, true, true, true, false, false, false, false]);
  });
});

test('the 9g layout is a 3x3 grid of squares', () => {
  const layout = getLayouts(9).find((entry) => entry.id === '9g');
  assert.deepEqual([layout.cols, layout.rows, layout.cells.length], [3, 3, 9]);
  const metrics = getFigureMetrics({ layout, outputWidth: 1000, gap: 10, backgroundColor: '#000000' });
  const rects = layout.cells.map((cell) => getCellRect(cell, 1, metrics));
  rects.forEach((rect) => assert.equal(rect.width, rect.height));
  assert.equal(new Set(rects.map((rect) => rect.y)).size, 3);
  assert.equal(new Set(rects.map((rect) => rect.x)).size, 3);
});

test('isSingleCell honors the layout unit for half-grid layouts', () => {
  const { isSingleCell } = window.FigureLayout;
  const sevenA = getLayouts(7).find((entry) => entry.id === '7a');
  assert.ok(sevenA.cells.every((cell) => isSingleCell(cell, sevenA)));
  assert.ok(sevenA.cells.every((cell) => !isSingleCell(cell)));
  // Same answer with or without a layout in 1-cell steps alongside
  const sixB = getLayouts(6).find((entry) => entry.id === '6b');
  assert.deepEqual(sixB.cells.map((cell) => isSingleCell(cell, sixB)), sixB.cells.map((cell) => isSingleCell(cell)));
});

test('isSingleCell is true only for 1x1 grid cells', () => {
  const { isSingleCell } = window.FigureLayout;
  const sixB = getLayouts(6).find((entry) => entry.id === '6b');
  assert.deepEqual(sixB.cells.map(isSingleCell), [true, true, true, true, false, false]);
  const threeL = getLayouts(3).find((entry) => entry.id === '3L');
  assert.deepEqual(threeL.cells.map(isSingleCell), [false, true, true]);
  const twoH34 = getLayouts(2).find((entry) => entry.id === '2h34');
  assert.deepEqual(twoH34.cells.map(isSingleCell), [true, true]);
});

test('getSmallestCellSide is the short side of the smallest cell, so labels share one size across mixed layouts', () => {
  const { getSmallestCellSide } = window.FigureLayout;
  const mixed = getLayouts(6).find((layout) => layout.id === '6b43');
  const metrics = getFigureMetrics({ layout: mixed, outputWidth: 1000, gap: 0, backgroundColor: '#000' });
  const sides = mixed.cells.map((cell) => {
    const rect = getCellRect(cell, 1, metrics);
    return Math.min(rect.displayWidth, rect.displayHeight);
  });
  assert.ok(Math.max(...sides) > Math.min(...sides), '6b43 mixes small and large cells');
  assert.equal(getSmallestCellSide(mixed, 1, metrics), Math.min(...sides));

  const grid = getLayouts(4).find((layout) => layout.id === '4g');
  const gridMetrics = getFigureMetrics({ layout: grid, outputWidth: 1000, gap: 0, backgroundColor: '#000' });
  const gridSide = Math.min(getCellRect(grid.cells[0], 1, gridMetrics).displayWidth, getCellRect(grid.cells[0], 1, gridMetrics).displayHeight);
  assert.equal(getSmallestCellSide(grid, 1, gridMetrics), gridSide, 'uniform grids keep the per-cell size');
  assert.equal(getSmallestCellSide(grid, 0.5, gridMetrics), Math.round(gridSide * 0.5), 'scale applies like getCellRect');
});

test('getLabelFontSize scales the smallest cell side by the ratio, for preview and export alike', () => {
  const { getLabelFontSize, getSmallestCellSide } = window.FigureLayout;
  const mixed = getLayouts(6).find((layout) => layout.id === '6b43');
  const metrics = getFigureMetrics({ layout: mixed, outputWidth: 1000, gap: 0, backgroundColor: '#000' });
  assert.equal(getLabelFontSize(mixed, 1, metrics, 0.08), Math.round(getSmallestCellSide(mixed, 1, metrics) * 0.08));
  assert.equal(getLabelFontSize(mixed, 0.5, metrics, 0.08), Math.round(getSmallestCellSide(mixed, 0.5, metrics) * 0.08));
});

test('getLabelPlacement anchors right/bottom labels by their edge, not by an assumed glyph width', () => {
  const { getLabelPlacement } = window.FigureLayout;
  assert.deepEqual(getLabelPlacement('tl', 40), { padding: 18, alignRight: false, alignBottom: false });
  assert.deepEqual(getLabelPlacement('tr', 40), { padding: 18, alignRight: true, alignBottom: false });
  assert.deepEqual(getLabelPlacement('bl', 40), { padding: 18, alignRight: false, alignBottom: true });
  assert.deepEqual(getLabelPlacement('br', 40), { padding: 18, alignRight: true, alignBottom: true });
});
