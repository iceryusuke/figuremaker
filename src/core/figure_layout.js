// ============================================================================
// Figure layout helpers
// ============================================================================

window.FigureLayout = (() => {
  const LAYOUTS = {
    1: [
      { id: '1', name: '1:1', cols: 1, rows: 1, cells: [[0, 0, 1, 1]] },
      { id: '1w', name: '4:3', cols: 1, rows: 1, figureAspectRatio: 4 / 3, cells: [[0, 0, 1, 1]] },
      { id: '1t', name: '3:4', cols: 1, rows: 1, figureAspectRatio: 3 / 4, cells: [[0, 0, 1, 1]] },
    ],
    2: [
      { id: '2h', name: '2 across', cols: 2, rows: 1, cells: [[0, 0, 1, 1], [1, 0, 2, 1]] },
      { id: '2v', name: '2 down', cols: 1, rows: 2, cells: [[0, 0, 1, 1], [0, 1, 1, 2]] },
      { id: '2hs', name: '2 across, square', cols: 2, rows: 1, figureAspectRatio: 1, cells: [[0, 0, 1, 1], [1, 0, 2, 1]] },
      { id: '2vs', name: '2 down, square', cols: 1, rows: 2, figureAspectRatio: 1, cells: [[0, 0, 1, 1], [0, 1, 1, 2]] },
      // At 3:2 overall, each cell is 3:4 (portrait) whatever the gap
      { id: '2h34', name: '2 across 3:4', cols: 2, rows: 1, figureAspectRatio: 3 / 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1]] },
    ],
    3: [
      { id: '3h', name: '3 across', cols: 3, rows: 1, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1]] },
      { id: '3v', name: '3 down', cols: 1, rows: 3, cells: [[0, 0, 1, 1], [0, 1, 1, 2], [0, 2, 1, 3]] },
      { id: '3L', name: '1 left + 2 right', cols: 2, rows: 2, cells: [[0, 0, 1, 2], [1, 0, 2, 1], [1, 1, 2, 2]] },
      { id: '3R', name: '2 left + 1 right', cols: 2, rows: 2, cells: [[0, 0, 1, 1], [0, 1, 1, 2], [1, 0, 2, 2]] },
      { id: '3T', name: '1 top + 2 bottom', cols: 2, rows: 2, cells: [[0, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2]] },
      { id: '3B', name: '2 top + 1 bottom', cols: 2, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 2, 2]] },
    ],
    4: [
      { id: '4g', name: '2×2', cols: 2, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2]] },
      { id: '4h', name: '4 across', cols: 4, rows: 1, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1]] },
      { id: '4v', name: '4 down', cols: 1, rows: 4, cells: [[0, 0, 1, 1], [0, 1, 1, 2], [0, 2, 1, 3], [0, 3, 1, 4]] },
      // Four portrait (3:4) crops side by side, e.g. head CT at four time points.
      // cellAspectRatio makes every cell 3:4, so the ratio holds whatever the gap
      { id: '4g34', name: '2×2 3:4', cols: 2, rows: 2, cellAspectRatio: 3 / 4, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2]] },
      { id: '4h34', name: '4 across 3:4', cols: 4, rows: 1, cellAspectRatio: 3 / 4, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1]] },
    ],
    5: [
      { id: '5a', name: '1 left + 4 right', cols: 3, rows: 2, cells: [[0, 0, 1, 2], [1, 0, 2, 1], [2, 0, 3, 1], [1, 1, 2, 2], [2, 1, 3, 2]] },
      { id: '5b', name: '4 left + 1 right', cols: 3, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2], [2, 0, 3, 2]] },
      // Five panels of equal size (five types of a classification, five time points, five cases ...).
      // Published five-panel figures mostly look like this rather than "1 large + 4 small". The two-row versions use half-cell steps (unit: 2), as with seven panels, to centre the shorter row
      { id: '5h', name: '5 across', cols: 5, rows: 1, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1], [4, 0, 5, 1]] },
      { id: '5c', name: '2 top + 3 bottom', cols: 6, rows: 4, unit: 2, cells: [[1, 0, 3, 2], [3, 0, 5, 2], [0, 2, 2, 4], [2, 2, 4, 4], [4, 2, 6, 4]] },
      { id: '5d', name: '3 top + 2 bottom', cols: 6, rows: 4, unit: 2, cells: [[0, 0, 2, 2], [2, 0, 4, 2], [4, 0, 6, 2], [1, 2, 3, 4], [3, 2, 5, 4]] },
    ],
    6: [
      // The layout buttons are shown in three columns, so each column holds one family:
      //   left = even grid, middle = 4 top + 2 bottom, right = 2 top + 4 bottom. The first row is 2:1, the second the 4:3 version
      // The first entry is the default (2 rows × 3 columns). This order is the display order
      { id: '6g', name: '2 rows × 3 columns', cols: 3, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [0, 1, 1, 2], [1, 1, 2, 2], [2, 1, 3, 2]] },
      // Four squares, and two landscape panels each as wide as two squares, in separate rows
      { id: '6b', name: '4 top + 2 bottom', cols: 4, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1], [0, 1, 2, 2], [2, 1, 4, 2]] },
      { id: '6c', name: '2 top + 4 bottom', cols: 4, rows: 2, cells: [[0, 0, 2, 1], [2, 0, 4, 1], [0, 1, 1, 2], [1, 1, 2, 2], [2, 1, 3, 2], [3, 1, 4, 2]] },
      { id: '6a', name: '3 rows × 2 columns', cols: 2, rows: 3, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2], [0, 2, 1, 3], [1, 2, 2, 3]] },
      // In `6b` / `6c` the landscape panels are 2:1 and so is the whole figure, which looks rather stretched.
      // These variants make the landscape panels 4:3 to bring the whole figure close to the golden ratio.
      // Half-cell steps (unit: 2): square = 2×2 cells, landscape = 4×3 cells. Overall 8:5 = 1.6, close to 1.618
      { id: '6b43', name: '4 top + 2 bottom 4:3', cols: 8, rows: 5, unit: 2, cells: [[0, 0, 2, 2], [2, 0, 4, 2], [4, 0, 6, 2], [6, 0, 8, 2], [0, 2, 4, 5], [4, 2, 8, 5]] },
      { id: '6c43', name: '2 top + 4 bottom 4:3', cols: 8, rows: 5, unit: 2, cells: [[0, 0, 4, 3], [4, 0, 8, 3], [0, 3, 2, 5], [2, 3, 4, 5], [4, 3, 6, 5], [6, 3, 8, 5]] },
    ],
    7: [
      // Seven equal squares in rows of 4 + 3, with the row of three centred (serial CT at seven time points, for example).
      // Centring needs a half-cell shift, so one square counts as 2×2 cells (unit: 2)
      { id: '7a', name: '4 top + 3 bottom', cols: 8, rows: 4, unit: 2, cells: [[0, 0, 2, 2], [2, 0, 4, 2], [4, 0, 6, 2], [6, 0, 8, 2], [1, 2, 3, 4], [3, 2, 5, 4], [5, 2, 7, 4]] },
      { id: '7b', name: '3 top + 4 bottom', cols: 8, rows: 4, unit: 2, cells: [[1, 0, 3, 2], [3, 0, 5, 2], [5, 0, 7, 2], [0, 2, 2, 4], [2, 2, 4, 4], [4, 2, 6, 4], [6, 2, 8, 4]] },
      // Four squares on top, three panels sharing the full width below (CT slices plus 3D renderings or photos, for example).
      // The whole figure is 8:5 (1.6), close to the golden ratio, as in `6b43`.
      // Square = 6×6 cells (unit: 6) so that both 4 and 3 divide evenly. The lower panels are 8×9 cells, slightly portrait (about 0.89 with the gap)
      { id: '7c', name: '4 top + 3 bottom, golden ratio', cols: 24, rows: 15, unit: 6, cells: [[0, 0, 6, 6], [6, 0, 12, 6], [12, 0, 18, 6], [18, 0, 24, 6], [0, 6, 8, 15], [8, 6, 16, 15], [16, 6, 24, 15]] },
      // Variant of `7c` with 4:3 lower panels, for images that read better slightly landscape (3D renderings, intraoperative photos).
      // Square = 3×3 cells (unit: 3), lower panels = 4×3 cells. The whole figure becomes 2:1, further from the golden ratio
      { id: '7d', name: '4 top + 3 bottom 4:3', cols: 12, rows: 6, unit: 3, cells: [[0, 0, 3, 3], [3, 0, 6, 3], [6, 0, 9, 3], [9, 0, 12, 3], [0, 3, 4, 6], [4, 3, 8, 6], [8, 3, 12, 6]] },
    ],
    8: [
      { id: '8g', name: '2 rows × 4 columns', cols: 4, rows: 2, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1], [0, 1, 1, 2], [1, 1, 2, 2], [2, 1, 3, 2], [3, 1, 4, 2]] },
      { id: '8a', name: '4 rows × 2 columns', cols: 2, rows: 4, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 2], [0, 2, 1, 3], [1, 2, 2, 3], [0, 3, 1, 4], [1, 3, 2, 4]] },
      // Three tiers for figures that mix image types, e.g. CT slices, then a 3D rendering and a photo, then two micrographs.
      // Square = 6×6 cells (unit: 6, the same step as 7c); the middle panels are 12×6 cells (2:1)
      // and the bottom ones 12×8 cells (3:2). The ratios are exact only at gap 0: gaps also go between the cells,
      // so a wider gap makes both tiers more landscape (2008 px wide: gap 6 -> 2.01 and 1.51, gap 30 -> 2.07 and 1.52; 1004 px wide, gap 60 -> 2.34 and 1.62)
      { id: '8t', name: '4 top + 2 middle + 2 bottom', cols: 24, rows: 20, unit: 6, cells: [[0, 0, 6, 6], [6, 0, 12, 6], [12, 0, 18, 6], [18, 0, 24, 6], [0, 6, 12, 12], [12, 6, 24, 12], [0, 12, 12, 20], [12, 12, 24, 20]] },
    ],
    9: [
      // Three rows of three (three views × three time points, nine types of a classification ...)
      { id: '9g', name: '3 rows × 3 columns', cols: 3, rows: 3, cells: [[0, 0, 1, 1], [1, 0, 2, 1], [2, 0, 3, 1], [0, 1, 1, 2], [1, 1, 2, 2], [2, 1, 3, 2], [0, 2, 1, 3], [1, 2, 2, 3], [2, 2, 3, 3]] },
    ],
  };

  function getLayouts(count) {
    return LAYOUTS[count] || LAYOUTS[1];
  }

  function calculatePxFromMm(mm, dpi) {
    return Math.round((mm / 25.4) * dpi);
  }

  function getFigureMetrics({ layout, outputWidth, gap, backgroundColor }) {
    // In layouts with subdivided cells (unit > 1), round the panel width to an integer first and divide it back into cells.
    // Rounding per cell would multiply the leftover at the right edge by `unit` and break the centring. With unit 1 this is the plain formula
    const unit = layout.unit || 1;
    const panelCols = layout.cols / unit;
    const panelWidth = Math.floor((outputWidth - gap * (panelCols + 1)) / panelCols);
    const cellWidth = unit === 1 ? panelWidth : (panelWidth - gap * (unit - 1)) / unit;
    const totalWidth = outputWidth;
    let cellHeight = cellWidth;
    // Cells with a cellAspectRatio (width / height) are portrait or landscape instead of square; the total height follows from the cells.
    // The height is rounded to whole pixels (the ratio is off by less than 1 px)
    if (typeof layout.cellAspectRatio === 'number' && layout.cellAspectRatio > 0) {
      cellHeight = Math.round(cellWidth / layout.cellAspectRatio);
    }
    // With half-cell steps and an odd number of rows (6b43 / 6c43) the height can end in .5, so round the total
    // (canvas dimensions are integers; the difference is under 1 px and falls in the bottom margin)
    let totalHeight = Math.round(gap * (layout.rows + 1) + cellHeight * layout.rows);

    if (typeof layout.figureAspectRatio === 'number' && layout.figureAspectRatio > 0) {
      totalHeight = Math.round(totalWidth / layout.figureAspectRatio);
      cellHeight = (totalHeight - gap * (layout.rows + 1)) / layout.rows;
    }

    return {
      layout,
      gap,
      cellWidth,
      cellHeight,
      totalWidth,
      totalHeight,
      backgroundColor,
    };
  }

  // Is this a 1×1 cell of the grid? In the current layouts that is the same as "a standard-size panel"
  // (layouts with a fixed figure or cell ratio have equal cells throughout, so all of them qualify).
  // In subdivided layouts one panel spans unit × unit cells, so pass the layout as well
  // (an object rather than a number, so that the index passed by `cells.map(isSingleCell)` is not misread).
  // Panel sync copies values only between these cells (larger cells are assumed to hold a different kind of image, such as a 3D rendering or a photo).
  function isSingleCell(cell, layout) {
    const unit = (layout && layout.unit) || 1;
    const [c1, r1, c2, r2] = cell;
    return c2 - c1 === unit && r2 - r1 === unit;
  }

  function getCellRect(cell, scale, metrics) {
    const { gap, cellWidth, cellHeight } = metrics;
    const [c1, r1, c2, r2] = cell;
    const x = gap + c1 * (cellWidth + gap);
    const y = gap + r1 * (cellHeight + gap);
    const width = (c2 - c1) * cellWidth + (c2 - c1 - 1) * gap;
    const height = (r2 - r1) * cellHeight + (r2 - r1 - 1) * gap;

    return {
      x,
      y,
      width,
      height,
      displayX: Math.round(x * scale),
      displayY: Math.round(y * scale),
      displayWidth: Math.round(width * scale),
      displayHeight: Math.round(height * scale),
    };
  }

  // Short side of the smallest cell in the figure (display size, with scale applied).
  // Panel label size is based on it. Basing the size on each cell's own short side would give uneven labels
  // in layouts that mix cell sizes, such as 4 top + 2 bottom.
  // In an even grid it equals the short side of every cell.
  function getSmallestCellSide(layout, scale, metrics) {
    return Math.min(...layout.cells.map((cell) => {
      const rect = getCellRect(cell, scale, metrics);
      return Math.min(rect.displayWidth, rect.displayHeight);
    }));
  }

  // Font size of the panel labels in px. Both the preview and the export use this.
  function getLabelFontSize(layout, scale, metrics, sizeRatio) {
    return Math.round(getSmallestCellSide(layout, scale, metrics) * sizeRatio);
  }

  // Placement of the panel labels. Right / bottom alignment puts the right / bottom edge of the text `padding` away from the cell edge.
  // Assuming a fixed glyph width (0.7em) when exporting would not match the preview, which uses CSS `right`:
  // I would land 0.4em too far left and M / W 0.2em too far right. The export therefore aligns with canvas textAlign.
  function getLabelPlacement(position, fontSize) {
    return {
      padding: Math.round(fontSize * 0.45),
      alignRight: position === 'tr' || position === 'br',
      alignBottom: position === 'bl' || position === 'br',
    };
  }

  return {
    getLayouts,
    calculatePxFromMm,
    getFigureMetrics,
    getLabelFontSize,
    getLabelPlacement,
    getSmallestCellSide,
    isSingleCell,
    getCellRect,
  };
})();
