// ============================================================================
// FigureMaker type definitions (reference only)
// ----------------------------------------------------------------------------
// Reference-only file that is not loaded at runtime.
// Type documentation used by editors and AI for completion and type inference.
// ============================================================================

/**
 * @typedef {Object} Panel
 * @property {HTMLImageElement} img - decoded image element
 * @property {string} name - file name
 * @property {number} w - source image width (px)
 * @property {number} h - source image height (px)
 * @property {string} src - Data URL or object URL
 * @property {'color'|'gray'} colorMode - display mode
 * @property {'black'|'white'|'yellow'} [labelColor] - label color for this panel only (if unset, the "Display" color)
 * @property {number} scale - user zoom (1 = 100%)
 * @property {number} ox - pan X offset (px)
 * @property {number} oy - pan Y offset (px)
 * @property {Annotation[]} arrows - annotations belonging to this panel
 */

/**
 * @typedef {Object} Annotation
 * @property {string} id - unique identifier (e.g. "arrow-1712345678901-abc12")
 * @property {number} x - relative X position within the panel (0–1)
 * @property {number} y - relative Y position within the panel (0–1)
 * @property {'arrow'|'arrowhead'|'mask'|'outline'|'asterisk'} type - annotation type
 * @property {'ellipse'|'rect'} [shape] - shape for outline
 * @property {number} angle - rotation angle (degrees)
 * @property {number} scale - overall scale
 * @property {string} color - display color key ("white", "black", "yellow", "red")
 * @property {number} size - base size ratio
 * @property {number} widthScale - width scale
 * @property {number} heightScale - height scale
 * @property {number} [headLengthScale] - arrowhead length scale of an arrow (arrow only)
 * @property {number} [strokeWidthScale] - stroke width scale (outline only)
 * @property {'solid'|'dashed'} lineStyle - line style (applies to outline / arrow)
 * @property {'classic'|'long'|'dense'|'dot'|'dashdot'} dashPattern - dash pattern
 */

/**
 * @typedef {Object} AppState
 * @property {number} count - current panel count (1–9)
 * @property {(Panel|null)[]} panels - panel array (slots for count)
 * @property {Object|null} layout - currently selected layout definition
 * @property {number} selected - index of the selected panel (-1 = none)
 * @property {string|null} selectedArrowId - ID of the selected annotation
 * @property {number} prevScale - preview display scale
 * @property {Object|null} annotationPreset - preset style for annotations
 * @property {number} pendingFileInputTargetIndex - target panel of the file dialog
 * @property {boolean} pendingFileInputReplace - whether the file selection is a replacement
 */

/**
 * @typedef {Object} FigureMetrics
 * @property {Object} layout - layout definition in use
 * @property {number} gap - gap between panels (px)
 * @property {number} cellWidth - cell width (px)
 * @property {number} cellHeight - cell height (px)
 * @property {number} totalWidth - total output width (px)
 * @property {number} totalHeight - total output height (px)
 * @property {string} backgroundColor - background color (CSS color string)
 */

/**
 * @typedef {Object} CellRect
 * @property {number} x - cell top-left X (output coordinates)
 * @property {number} y - cell top-left Y (output coordinates)
 * @property {number} width - cell width (output coordinates)
 * @property {number} height - cell height (output coordinates)
 * @property {number} displayX - cell top-left X (preview coordinates)
 * @property {number} displayY - cell top-left Y (preview coordinates)
 * @property {number} displayWidth - cell width (preview coordinates)
 * @property {number} displayHeight - cell height (preview coordinates)
 */

/**
 * @typedef {Object} HistoryEntry
 * @property {Object} snapshot - return value of AppSnapshot.capture()
 * @property {string} serialized - JSON string of the snapshot
 */

/**
 * @typedef {Object} ImportResult
 * @property {Panel[]} panels - panels loaded successfully
 * @property {ImportNotice|null} notice - notice about failures / limit overflow
 */

/**
 * @typedef {Object} ImportNotice
 * @property {number} failedImageCount - number of failed loads
 * @property {number} skippedCount - number discarded for exceeding the load limit
 * @property {'noSlot'|'singleTarget'|null} skippedReason - why they were discarded (not enough empty panels / drop onto a single panel)
 */
