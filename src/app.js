// ============================================================================
// FigureMaker
// ----------------------------------------------------------------------------
// Local tool that arranges several images into a single figure,
// lets you adjust it in a preview, and exports a high-resolution PNG.
//
// Broad division of responsibilities:
// - constants: fixed values used by the layout and UI
// - DOM / state: element references and application state
// - render: drawing the sidebar and preview
// - interaction: drag, zoom and other operations
// - output: building the canvas for the final PNG
//
// Where to follow the main flows:
// - image loading: loadFiles / loadFilesPrioritizingSelection / loadFilesIntoPanel
// - selection change: selectPanel / selectArrow / refreshSelectionViews
// - preview rebuild: buildFigure
// - export: doDownload -> outputManager.generateOutput
// - initialization: bindEvents -> init
// ============================================================================

const {
  LETTERS,
  MAX_PANEL_COUNT,
  MAX_PANEL_IMAGE_SCALE,
  MIN_PANEL_ROTATION,
  MAX_PANEL_ROTATION,
  PANEL_ROTATION_STEP,
  MIN_STAGE_VIEW_SCALE,
  DEFAULT_MAX_STAGE_VIEW_SCALE,
  STAGE_VIEW_SCALE_HEADROOM,
  PANEL_COLORS,
} = window.AppConstants;

const {
  bindOptionChipGroup: bindOptionChipGroupBase,
  getLabel: getLabelBase,
  getLabelColor: getLabelColorBase,
  getLabelFont: getLabelFontBase,
  getSlotLabel: getSlotLabelBase,
  syncDisplayChipControls: syncDisplayChipControlsBase,
  syncGapPxControls: syncGapPxControlsBase,
} = window.AppViewHelpers;

const {
  getReferenceAnnotation: getReferenceAnnotationBase,
  getSelectedArrow: getSelectedArrowBase,
  sanitizeSelectionState: sanitizeSelectionStateBase,
  syncArrowSelectionFromDom: syncArrowSelectionFromDomBase,
  updateAnnotationPreset: updateAnnotationPresetBase,
} = window.AppSelectionHelpers;

const {
  describeFiles: describeFilesBase,
  loadFiles: loadFilesBase,
  loadFilesIntoPanel: loadFilesIntoPanelBase,
  loadFilesPrioritizingSelection: loadFilesPrioritizingSelectionBase,
} = window.AppFileHelpers;

const {
  doCopy: doCopyBase,
  doDownload: doDownloadBase,
  generateOutput: generateOutputBase,
  getOutputDpi: getOutputDpiBase,
} = window.AppOutputHelpers;

// Short helper for DOM lookup.
const $ = (id) => document.getElementById(id);

// Collect frequently used DOM elements up front,
// so that future UI extensions can also start from this object.
const DOM = window.AppDom.collect($);

// State of the whole application.
// Both the preview and the final output read from it.
const state = window.AppState.createInitialState();

const selectionState = window.SelectionState.create(state);


// ----------------------------------------------------------------------------
// App shell helpers
// ----------------------------------------------------------------------------
// `app.js` should ultimately stay an entry point responsible for overall wiring and initialization.
// The functions below are to be moved gradually into app / core / ui / feature units,
// so for now the groups of responsibilities are kept visible.


// ----------------------------------------------------------------------------
// Basic utilities
// ----------------------------------------------------------------------------

function getLayouts(count) {
  return window.FigureLayout.getLayouts(count);
}

// Returns the label text for a panel number according to the current label settings.
function getLabel(index) {
  return getLabelBase({ DOM, LETTERS, state }, index);
}

function getSlotLabel(index) {
  return getSlotLabelBase(index);
}

// Reads the font settings for label drawing from the UI.
function getLabelFont() {
  return getLabelFontBase(DOM);
}

// Converts the simple color names used in the UI into actual CSS colors.
function getLabelColor(value) {
  return getLabelColorBase(value);
}

function bindOptionChipGroup(picker, select) {
  bindOptionChipGroupBase(picker, select);
}

function syncDisplayChipControls() {
  syncDisplayChipControlsBase(DOM);
}

function syncGapPxControls(value = DOM.gapPx.value) {
  syncGapPxControlsBase(DOM, value);
}

function getStageViewScaleBounds(knownFitScale) {
  let fitScale = knownFitScale;

  if (!(fitScale > 0) && state.layout && DOM.canvasArea) {
    const { totalWidth, totalHeight } = getFigureMetrics();
    const availableWidth = Math.max(80, DOM.canvasArea.clientWidth - 40);
    const availableHeight = Math.max(80, DOM.canvasArea.clientHeight - 40);
    fitScale = Math.max(0.05, Math.min(1, availableWidth / totalWidth, availableHeight / totalHeight));
  }

  const adaptiveMax = fitScale > 0
    ? Math.ceil(((1 / fitScale) * STAGE_VIEW_SCALE_HEADROOM) * 20) / 20
    : DEFAULT_MAX_STAGE_VIEW_SCALE;

  return {
    min: MIN_STAGE_VIEW_SCALE,
    max: Math.max(DEFAULT_MAX_STAGE_VIEW_SCALE, adaptiveMax),
  };
}

function syncStageZoomUi() {
  const { min, max } = getStageViewScaleBounds();
  DOM.stageZoom.min = String(Math.round(min * 100));
  DOM.stageZoom.max = String(Math.round(max * 100));
  DOM.stageZoom.value = String(Math.round(state.viewScale * 100));
  DOM.stageZoomVal.textContent = `${Math.round(state.viewScale * 100)}%`;
}

function clampViewScale(value) {
  const { min, max } = getStageViewScaleBounds();
  return Math.max(min, Math.min(max, value));
}

function setViewScale(nextScale) {
  state.viewScale = +clampViewScale(nextScale).toFixed(2);
  syncStageZoomUi();
  if (state.layout) buildFigure();
}

function syncLanguageButtons() {
  const currentLanguage = window.I18n.getLanguage();
  const buttons = [
    { element: DOM.langEnBtn, language: 'en', titleKey: 'header.languageEnglish' },
    { element: DOM.langJaBtn, language: 'ja', titleKey: 'header.languageJapanese' },
  ];

  buttons.forEach(({ element, language, titleKey }) => {
    if (!element) return;
    const active = currentLanguage === language;
    element.classList.toggle('active', active);
    element.setAttribute('aria-pressed', active ? 'true' : 'false');
    element.setAttribute('title', window.I18n.t(titleKey));
    element.setAttribute('aria-label', window.I18n.t(titleKey));
  });
}

// Appends the shortcut to the Undo/Redo button tooltips (modifier key depends on the platform).
function applyShortcutHints() {
  const mod = window.RuntimeBridge.getShortcutModifier();
  if (DOM.undoBtn) {
    const label = `${window.I18n.t('header.undo')} · ${mod}Z`;
    DOM.undoBtn.setAttribute('title', label);
    DOM.undoBtn.setAttribute('aria-label', label);
  }
  if (DOM.redoBtn) {
    const label = `${window.I18n.t('header.redo')} · ${mod}⇧Z`;
    DOM.redoBtn.setAttribute('title', label);
    DOM.redoBtn.setAttribute('aria-label', label);
  }
}

function bindRangeFocusRelease(input) {
  if (!input) return;

  const releaseFocus = () => {
    input.blur();
  };

  input.addEventListener('pointerup', releaseFocus);
  input.addEventListener('pointercancel', releaseFocus);
  input.addEventListener('change', releaseFocus);
}

function getSelectedPanel() {
  return state.panels[state.selected] || null;
}

function getPanelSlotCount() {
  return state.layout?.cells?.length || state.count;
}

function getFilledPanelCount() {
  return state.panels.slice(0, getPanelSlotCount()).filter(Boolean).length;
}

function hasPanels() {
  return getFilledPanelCount() > 0;
}

function hasVisibleFigure() {
  return Boolean(state.layout);
}

// ----------------------------------------------------------------------------
// Debug / file picker state
// ----------------------------------------------------------------------------

const debugTools = window.AppDebug.create({
  state,
  getPanelSlotCount,
  getFilledPanelCount,
});

function pushDebugLog(scope, message, details = null) {
  debugTools.pushLog(scope, message, details);
}

debugTools.init();

function resetPendingFileInputAction() {
  state.pendingFileInputTargetIndex = -1;
  state.pendingFileInputReplace = false;
}

function openFilePicker(options = {}) {
  const {
    replace = false,
    targetIndex = -1,
  } = options;

  state.pendingFileInputTargetIndex = Number.isInteger(targetIndex) ? targetIndex : -1;
  state.pendingFileInputReplace = !!replace;
  window.RuntimeBridge.openFileSelection(DOM.fileInput);
}

// ----------------------------------------------------------------------------
// Panel / annotation state accessors
// ----------------------------------------------------------------------------

function ensurePanelSlots() {
  while (state.panels.length < MAX_PANEL_COUNT) state.panels.push(null);
}

function getNextFilledPanelIndex(startIndex = 0) {
  for (let i = startIndex; i < getPanelSlotCount(); i += 1) {
    if (state.panels[i]) return i;
  }
  return -1;
}

function getSelectedArrow() {
  return getSelectedArrowBase({
    getPanelSlotCount,
    getSelectedPanel,
    selectionState,
    state,
  });
}

function getReferenceAnnotation(panel, type) {
  return getReferenceAnnotationBase({ state }, panel, type);
}

function updateAnnotationPreset(annotation) {
  updateAnnotationPresetBase({ state }, annotation);
}

// ----------------------------------------------------------------------------
// Figure metrics / display helpers
// ----------------------------------------------------------------------------

// Generates the SVG of the crosshair guide shown over the preview.
// It is used only as a preview overlay and is never burned into the real image.
function makeGridSVG(width, height) {
  const stroke = 'rgba(255,255,255,0.5)';
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;">
    <line x1="${width / 2}" y1="0" x2="${width / 2}" y2="${height}" stroke="${stroke}" stroke-width="1" stroke-dasharray="5 4"/>
    <line x1="0" y1="${height / 2}" x2="${width}" y2="${height / 2}" stroke="${stroke}" stroke-width="1" stroke-dasharray="5 4"/>
  </svg>`;
}

// Computes the overall figure size and cell dimensions from the current output settings.
// Preview and final export must use the same result,
// so the calculation lives in one place to prevent drift.
function getFigureMetrics() {
  return window.FigureLayout.getFigureMetrics({
    layout: state.layout,
    outputWidth: parseInt(DOM.pxW.value, 10) || 1004,
    gap: parseInt(DOM.gapPx.value, 10) || 0,
    backgroundColor: DOM.bgColor.value,
  });
}

// Returns logical and display coordinates for one cell of the layout.
// scale is the preview reduction ratio used to fit the figure into the stage.
function getCellRect(cell, scale) {
  return window.FigureLayout.getCellRect(cell, scale, getFigureMetrics());
}

// Derives the output px from mm and dpi.
// This computes the required pixel count; it is not about embedding DPI metadata.
function updatePxFromMm() {
  const mm = parseFloat(DOM.mmW.value);
  const dpi = parseInt(DOM.dpiSel.value, 10);
  if (!Number.isNaN(mm) && mm > 0) {
    DOM.pxW.value = window.FigureLayout.calculatePxFromMm(mm, dpi);
  }
}

// Conversely, when px is typed by hand, update mm to match at the current dpi.
// Otherwise the mm field stays stale: the export would use the px / dpi width, and the display and the
// printed width would disagree.
function updateMmFromPx() {
  const px = parseInt(DOM.pxW.value, 10);
  const dpi = parseInt(DOM.dpiSel.value, 10);
  if (!Number.isNaN(px) && px > 0) {
    DOM.mmW.value = String(Math.round((px / dpi) * 25.4 * 10) / 10);
  }
}

// Enables/disables the look of the label settings UI according to the show-label toggle.
function updateLabelOptionsState() {
  const enabled = DOM.showLabel.checked;
  if (DOM.lblDetailOpts) {
    DOM.lblDetailOpts.style.opacity = enabled ? '1' : '0.38';
    DOM.lblDetailOpts.style.pointerEvents = enabled ? '' : 'none';
  }
  if (DOM.lblSingleField) DOM.lblSingleField.style.display = state.count === 1 ? '' : 'none';
  syncDisplayChipControls();
}

function syncSingleLabelOptions(preferredValue = 'A') {
  if (!DOM.lblSingle) return;
  const values = Array.from(LETTERS);
  const nextValue = values.includes(preferredValue) ? preferredValue : 'A';
  DOM.lblSingle.innerHTML = values.map((value) => `<option value="${value}">${value}</option>`).join('');
  DOM.lblSingle.value = nextValue;
}

// ----------------------------------------------------------------------------
// Snapshot / history wiring
// ----------------------------------------------------------------------------

function captureSnapshot() {
  return window.AppSnapshot.capture({ DOM, state });
}

function invalidateGeneratedOutput() {
  outputManager?.invalidateCachedOutput();
  // Every operation that changes the output goes through here, so the effective DPI in the panel list is
  // updated here too (including other panels moved by sync).
  renderer?.syncEffectiveDpiMarks();
}

function setImportNotice(message) {
  state.importNotice = message || null;
  renderPanelList();
}

function applySnapshot(snapshot) {
  window.AppSnapshot.apply({
    DOM,
    buildFigure,
    buildLayoutButtons,
    ensurePanelSlots,
    getLayouts,
    invalidateGeneratedOutput,
    renderCountButtons,
    snapshot,
    state,
    syncSingleLabelOptions,
    updateLabelOptionsState,
  });
  selectionState.restore({
    count: state.count,
    selected: snapshot.selected,
    selectedArrowId: snapshot.selectedArrowId,
  });
  // The panels have been replaced wholesale, so we no longer know which panel each reorder mark pointed to.
  clearPanelMarks();
}

const historyApi = window.AppHistory.create({
  DOM,
  applySnapshot,
  captureSnapshot,
  invalidateGeneratedOutput,
});

const historyManager = historyApi.manager;

function commitHistory(options) {
  historyApi.commit(options);
}

function scheduleHistoryCommit() {
  historyApi.schedule();
}

function flushHistoryCommit() {
  historyApi.flush();
}

function undoHistory() {
  historyApi.undo();
}

function redoHistory() {
  historyApi.redo();
}

// ----------------------------------------------------------------------------
// Selection sanitizing / geometry lookup
// ----------------------------------------------------------------------------

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable="true"]');
}

function blurActiveEditor() {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return;
  if (!isEditableTarget(activeElement)) return;
  activeElement.blur();
}

function getSelectedCellRect() {
  if (!state.layout || state.selected < 0 || state.selected >= state.layout.cells.length) return null;
  return getCellRect(state.layout.cells[state.selected], state.prevScale);
}

function getPanelIndexFromClientPoint(clientX, clientY) {
  if (!state.layout || !DOM.figWrap) return -1;

  const hoveredElement = document.elementFromPoint(clientX, clientY);
  const hoveredOverlay = hoveredElement?.closest?.('.pov');
  const hoveredPanelIndex = hoveredOverlay?.dataset?.panelIndex;
  if (hoveredPanelIndex != null) {
    const parsedIndex = parseInt(hoveredPanelIndex, 10);
    if (!Number.isNaN(parsedIndex)) return parsedIndex;
  }

  const figureRect = DOM.figWrap.getBoundingClientRect();
  const localX = clientX - figureRect.left;
  const localY = clientY - figureRect.top;

  if (localX < 0 || localY < 0 || localX > figureRect.width || localY > figureRect.height) return -1;

  for (let i = 0; i < state.layout.cells.length; i += 1) {
    const rect = getCellRect(state.layout.cells[i], state.prevScale);
    const withinX = localX >= rect.displayX && localX <= rect.displayX + rect.displayWidth;
    const withinY = localY >= rect.displayY && localY <= rect.displayY + rect.displayHeight;
    if (withinX && withinY) return i;
  }

  return -1;
}

// While an annotation is being dragged, returns the panel with an image under the pointer.
// null over an empty slot or outside the figure. Used to decide where the annotation lands when moved to another panel.
function getAnnotationDropTarget(clientX, clientY) {
  const panelIndex = getPanelIndexFromClientPoint(clientX, clientY);
  if (panelIndex < 0) return null;
  const panel = state.panels[panelIndex];
  const cell = state.layout?.cells[panelIndex];
  const overlay = DOM.figWrap.querySelector(`.pov[data-panel-index="${panelIndex}"]`);
  if (!panel || !cell || !overlay) return null;
  const rect = getCellRect(cell, state.prevScale);
  return { panelIndex, panel, overlay, width: rect.displayWidth, height: rect.displayHeight };
}

function describeFiles(fileList) {
  return describeFilesBase(fileList);
}

function syncArrowSelectionFromDom() {
  return syncArrowSelectionFromDomBase({
    getSelectedArrow,
    refreshSelectionViews,
    selectionState,
  });
}

function sanitizeSelectionState() {
  return sanitizeSelectionStateBase({
    getPanelSlotCount,
    refreshSelectionViews,
    renderer,
    selectionState,
    state,
  });
}

function removeSelectedArrow() {
  sanitizeSelectionState();
  const panel = getSelectedPanel();
  const arrow = getSelectedArrow() || syncArrowSelectionFromDom();
  if (!panel || !arrow || !Array.isArray(panel.arrows)) return false;
  panel.arrows = panel.arrows.filter((candidate) => candidate.id !== arrow.id);
  selectionState.clearSelectedArrow();
  buildFigure();
  commitHistory();
  return true;
}

function duplicateSelectedArrow() {
  sanitizeSelectionState();
  const panel = getSelectedPanel();
  const arrow = getSelectedArrow() || syncArrowSelectionFromDom();
  const rect = getSelectedCellRect();
  if (!panel || !arrow || !rect || !Array.isArray(panel.arrows)) return false;

  const duplicate = window.AnnotationState.createAnnotation({
    color: arrow.color,
    heightScale: arrow.heightScale,
    referenceArrowhead: arrow.type === 'arrowhead' ? arrow : null,
    shape: arrow.shape,
    strokeWidthScale: arrow.strokeWidthScale,
    style: window.AnnotationState.cloneAnnotationStyle(arrow),
    type: arrow.type,
    widthScale: arrow.widthScale,
  });

  duplicate.x = arrow.x;
  duplicate.y = arrow.y;
  window.Annotations.offsetAnnotationWithPanelDelta(duplicate, panel, rect.displayWidth, rect.displayHeight, 24, 24);
  window.Annotations.clampAnnotationPosition(duplicate, rect.displayWidth, rect.displayHeight, panel);

  panel.arrows.push(duplicate);
  selectionState.setSelectedArrow(duplicate.id);
  updateAnnotationPreset(duplicate);
  annotationControls.syncFromAnnotation(duplicate);
  buildFigure();
  commitHistory();
  return true;
}

// ----------------------------------------------------------------------------
// Panel order (sidebar reordering)
// ----------------------------------------------------------------------------

// Reorder marks only mean something within the visible slots.
// Make sure marks for rows that disappeared do not linger when the panel count or layout changes.
function getMarkedPanelIndices() {
  const slots = getPanelSlotCount();
  return state.markedPanels.filter((index) => index >= 0 && index < slots && state.panels[index]);
}

function isPanelMarked(index) {
  return getMarkedPanelIndices().includes(index);
}

function clearPanelMarks() {
  if (state.markedPanels.length === 0) return false;
  state.markedPanels = [];
  return true;
}

function togglePanelMark(index) {
  const marked = getMarkedPanelIndices();
  state.markedPanels = marked.includes(index)
    ? marked.filter((candidate) => candidate !== index)
    : marked.concat(index).sort((a, b) => a - b);
  renderPanelList();
}

// The work behind dragging a sidebar row and dropping it.
// `mode` is 'insert' (place in between and shift) or 'swap' (exchange the two).
// If the request would move nothing, it does nothing, returns false and pushes no history.
function movePanels({ sourceIndices, targetIndex, mode }) {
  const slots = getPanelSlotCount();
  const result = window.PanelOrder.reorder({
    mode,
    panels: state.panels,
    slotCount: slots,
    sourceIndices,
    targetIndex,
  });
  if (!result) return false;

  pushDebugLog('panel', 'move panels', {
    before: debugTools.getStateSummary(),
    mode,
    sourceIndices,
    targetIndex,
  });

  applyPanelOrder(result);
  return true;
}

// Restores the order to the "import order". Only the order is restored:
// image, zoom, position, tilt, display and annotations move along with their panel.
// If nothing would move (already in import order), returns false and pushes no history.
function restorePanelOrder() {
  const result = window.PanelOrder.restoreImportOrder({
    panels: state.panels,
    slotCount: getPanelSlotCount(),
  });
  if (!result) return false;

  pushDebugLog('panel', 'restore panel order', {
    before: debugTools.getStateSummary(),
  });

  applyPanelOrder(result);
  return true;
}

// Applies a reordering result to the state. Shared by movePanels and restorePanelOrder.
function applyPanelOrder(result) {
  // Read the marks before replacing `state.panels`.
  // They are read by "is there a panel there now", so after the replacement old indices would be dropped.
  const markedBefore = getMarkedPanelIndices();
  state.panels = result.panels;
  // The selected panel and the marks follow the panels that moved,
  // so that you can move them several times in a row without picking them up again.
  selectionState.setSelectedPanel(window.PanelOrder.remapIndex(result.indexMap, state.selected));
  state.markedPanels = markedBefore
    .map((index) => window.PanelOrder.remapIndex(result.indexMap, index))
    .sort((a, b) => a - b);

  buildFigure();
  commitHistory();
}

function removePanelAt(index) {
  if (index < 0 || index >= getPanelSlotCount() || !state.panels[index]) return false;
  pushDebugLog('panel', 'remove panel', {
    index,
    before: debugTools.getStateSummary(),
  });
  window.PanelIO.releasePanel(state.panels[index]);
  state.panels[index] = null;
  selectionState.clearSelectedArrow();
  let nextIndex = -1;
  for (let i = index; i < getPanelSlotCount(); i += 1) {
    if (state.panels[i]) {
      nextIndex = i;
      break;
    }
  }
  if (nextIndex < 0) {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (state.panels[i]) {
        nextIndex = i;
        break;
      }
    }
  }
  selectionState.setSelectedPanel(nextIndex);
  buildFigure();
  commitHistory();
  return true;
}

function removeSelectedItem() {
  if (removeSelectedArrow()) return true;
  if (state.selected < 0) return false;
  return removePanelAt(state.selected);
}

function nudgeSelectedItem(deltaX, deltaY) {
  sanitizeSelectionState();
  const rect = getSelectedCellRect();
  if (!rect) return false;

  const arrow = getSelectedArrow() || syncArrowSelectionFromDom();
  if (arrow) {
    const panel = getSelectedPanel();
    window.Annotations.offsetAnnotationWithPanelDelta(arrow, panel, rect.displayWidth, rect.displayHeight, deltaX, deltaY);
    if (panel) window.Annotations.clampAnnotationPosition(arrow, rect.displayWidth, rect.displayHeight, panel);
    buildFigure();
    scheduleHistoryCommit();
    return true;
  }

  const panel = getSelectedPanel();
  if (!panel) return false;
  const offsetDelta = window.PanelTransform.getPanelOffsetDeltaFromScreenDelta(panel, deltaX, deltaY);
  window.Annotations.applyPanelTransform(panel, rect.displayWidth, rect.displayHeight, () => {
    panel.ox += offsetDelta.x;
    panel.oy += offsetDelta.y;
  });
  syncPanelTransformsFrom(state.selected);
  buildFigure();
  updateSelectedPanelInfo(state.selected, panel);
  scheduleHistoryCommit();
  return true;
}

function setDropActive(active) {
  DOM.canvasArea.classList.toggle('drag-over', active);
}

// ----------------------------------------------------------------------------
// Panel sync (when lining up adjacent slices, copy one panel's position, zoom and tilt to the other single-cell panels)
// ----------------------------------------------------------------------------

// Only 1x1 grid cells (i.e. standard-size panels; unit-sized ones in half-cell layouts) take part.
// By design, larger cells are assumed to hold a different kind of image (a 3D rendering, an intraoperative photo),
// so they are neither the source nor a target.
// The source panel's scale / tilt are copied as they are; ox / oy are copied so the image shifts by the same amount.
// ox / oy are preview pixels, so with different cell sizes (e.g. 3L) the same value means a different shift on the image;
// they are converted by the ratio of the base fit scale (same formula as baseScale in getPanelImageRect).
// If both cell and image sizes match, the ratio is 1, which is the same as copying the values directly.
// Returns the indices of the changed panels. The caller decides how to redraw (the DOM cannot be rebuilt mid-drag).
function syncPanelTransformsFrom(sourceIndex) {
  if (!state.syncPanels || !state.layout) return [];
  const source = state.panels[sourceIndex];
  if (!source || !window.FigureLayout.isSingleCell(state.layout.cells[sourceIndex], state.layout)) return [];
  const sourceRect = getCellRect(state.layout.cells[sourceIndex], state.prevScale);
  const sourceBase = Math.max(sourceRect.displayWidth / source.w, sourceRect.displayHeight / source.h);
  const rotation = window.PanelTransform.getPanelRotation(source);
  const changed = [];
  state.layout.cells.forEach((cell, index) => {
    if (index === sourceIndex || !window.FigureLayout.isSingleCell(cell, state.layout)) return;
    const panel = state.panels[index];
    if (!panel) return;
    const rect = getCellRect(cell, state.prevScale);
    const ratio = Math.max(rect.displayWidth / panel.w, rect.displayHeight / panel.h) / sourceBase;
    window.Annotations.applyPanelTransform(panel, rect.displayWidth, rect.displayHeight, () => {
      panel.scale = source.scale;
      panel.ox = source.ox * ratio;
      panel.oy = source.oy * ratio;
      window.PanelTransform.setPanelRotation(panel, rotation);
    });
    changed.push(index);
  });
  return changed;
}

// Entry point for the toolbar and mid-drag calls. Redraws only the panels that were written to, in place
function propagatePanelTransform(sourceIndex) {
  syncPanelTransformsFrom(sourceIndex).forEach((index) => renderer.refreshPanelAt(index));
}

function renderSyncButton() {
  if (!DOM.syncBtn) return;
  DOM.syncBtn.setAttribute('aria-pressed', state.syncPanels ? 'true' : 'false');
}

// When turned on, the others are aligned to the selected panel (the intended use is: adjust one, then turn on).
// Turning it off does not restore values. The toggle itself is not recorded in history (only the alignment is one step)
function toggleSyncPanels() {
  state.syncPanels = !state.syncPanels;
  renderSyncButton();
  if (!state.syncPanels) return;
  if (!syncPanelTransformsFrom(state.selected).length) return;
  buildFigure();
  commitHistory();
}

// ----------------------------------------------------------------------------
// Module wiring
// ----------------------------------------------------------------------------

let renderer;
let fileLoader;
let outputManager;

const annotationControls = window.AnnotationControls.create({
  DOM,
  buildFigure,
  commitHistory,
  duplicateSelectedArrow,
  getReferenceAnnotation,
  getSelectedArrow,
  getSelectedCellRect,
  getSelectedPanel,
  renderArrowControls,
  renderArrowList,
  scheduleHistoryCommit,
  selectionState,
  state,
  updateAnnotationPreset,
});

const interactions = window.EditorInteractions.create({
  applyPopState: historyApi.applyPopState,
  buildFigure: () => renderer.buildFigure(),
  drawPanel: (...args) => renderer.drawPanel(...args),
  getAnnotationDropTarget,
  refreshAfterArrowTransform: () => renderer.buildFigure(),
  refreshPanelOverlay: (...args) => renderer.refreshPanelOverlay(...args),
  isPanelSelected: (index) => state.selected === index,
  getSelectedIndex: () => state.selected,
  hasPanels,
  isEditableTarget,
  loadFiles: (...args) => loadFiles(...args),
  loadFilesIntoPanel: (...args) => loadFilesIntoPanel(...args),
  nudgeSelectedItem,
  duplicateSelectedArrow,
  propagatePanelTransform,
  redoHistory,
  removeSelectedItem,
  scheduleHistoryCommit,
  setDropActive,
  MAX_PANEL_IMAGE_SCALE,
  syncSelectedAnnotationControls: (annotation) => {
    updateAnnotationPreset(annotation);
    annotationControls.syncFromAnnotation(annotation);
  },
  undoHistory,
  updateArrowElement: (...args) => renderer.updateArrowElement(...args),
  updateSelectedPanelInfo: (...args) => renderer.updateSelectedPanelInfo(...args),
});

renderer = window.Renderer.create({
  blurActiveEditor,
  DOM,
  getStageViewScaleBounds,
  MAX_PANEL_IMAGE_SCALE,
  MIN_PANEL_ROTATION,
  MAX_PANEL_ROTATION,
  PANEL_ROTATION_STEP,
  PANEL_COLORS,
  commitHistory,
  ensurePanelSlots,
  getCellRect,
  getFigureMetrics,
  getOutputDpi,
  getFilledPanelCount,
  getLabel,
  getLabelColor,
  getLabelFont,
  getSlotLabel,
  getLayouts,
  getNextFilledPanelIndex,
  getPanelSlotCount,
  getSelectedArrow,
  getSelectedPanel,
  interactions,
  loadFilesIntoPanel: (...args) => loadFilesIntoPanel(...args),
  makeGridSVG,
  openFilePicker,
  propagatePanelTransform,
  rememberAnnotationStyle: updateAnnotationPreset,
  renderOutlineDashPatternControl: () => annotationControls.renderDashPatternControl(),
  syncAnnotationTypeUi: (value) => annotationControls.syncTypePicker(value),
  syncAnnotationColorUi: (value) => annotationControls.syncColorPicker(value),
  syncOutlineShapeUi: (value) => annotationControls.syncOutlineShapePicker(value),
  syncOutlineLineStyleUi: (value) => annotationControls.syncOutlineLineStylePicker(value),
  removePanelAt,
  removeSelectedArrow,
  duplicateSelectedArrow,
  scheduleHistoryCommit,
  flushHistoryCommit,
  selectionState,
  setDropActive,
  state,
  updateLabelOptionsState,
  clearPanelMarks,
  getMarkedPanelIndices,
  isPanelMarked,
  movePanels,
  togglePanelMark,
});

fileLoader = window.AppFileLoader.create({
  DOM,
  buildFigure,
  commitHistory,
  ensurePanelSlots,
  getFilledPanelCount,
  getPanelSlotCount,
  renderPanelList,
  setImportNotice,
  selectionState,
  state,
});

outputManager = window.AppOutput.create({
  DOM,
  applyGrayscale,
  getFigureMetrics,
  getLabel,
  getLabelColor,
  getLabelFont,
  hasPanels,
  state,
});

function renderCountButtons() {
  renderer.renderCountButtons();
}

function buildLayoutButtons() {
  renderer.buildLayoutButtons();
}

function updateSelectedPanelInfo(index, panel) {
  renderer.updateSelectedPanelInfo(index, panel);
}

function renderPanelList() {
  renderer.renderPanelList();
}

function renderArrowList() {
  renderer.renderArrowList();
}

function renderArrowControls() {
  renderer.renderArrowControls();
}

function refreshSelectionViews(options) {
  renderer.refreshSelectionViews(options);
}

function selectArrow(arrowId) {
  renderer.selectArrow(arrowId);
}

function selectPanel(index) {
  pushDebugLog('selection', 'select panel', {
    index,
    before: debugTools.getStateSummary(),
  });
  renderer.selectPanel(index);
}

function applyGrayscale(context, width, height) {
  renderer.applyGrayscale(context, width, height);
}

function drawPanel(canvas, panel, width, height) {
  renderer.drawPanel(canvas, panel, width, height);
}

function buildFigure() {
  sanitizeSelectionState();
  invalidateGeneratedOutput();
  renderer.buildFigure();
}

// ----------------------------------------------------------------------------
// File loading
// ----------------------------------------------------------------------------

// Entry points for maintenance:
// - normal add: loadFiles()
// - selected empty panel first: loadFilesPrioritizingSelection()
// - replace a given panel: loadFilesIntoPanel()

// Loads the selected files and adds them as panels, up to the number of remaining slots.
// Rebuilds the preview once loading has finished.
async function loadFiles(fileList) {
  await loadFilesBase({
    debugTools,
    fileList,
    fileLoader,
    panelIO: window.PanelIO,
    pushDebugLog,
  });
}

async function loadFilesPrioritizingSelection(fileList, preferredIndex) {
  await loadFilesPrioritizingSelectionBase({
    debugTools,
    fileList,
    fileLoader,
    panelIO: window.PanelIO,
    preferredIndex,
    pushDebugLog,
  });
}

async function loadFilesIntoPanel(fileList, targetIndex) {
  await loadFilesIntoPanelBase({
    debugTools,
    fileList,
    fileLoader,
    panelIO: window.PanelIO,
    pushDebugLog,
    targetIndex,
  });
}

// ----------------------------------------------------------------------------
// Final output
// ----------------------------------------------------------------------------

// Entry points for maintenance:
// - get DPI: getOutputDpi()
// - create the output canvas: generateOutput()
// - save path: doDownload()

// Returns the output DPI setting as a number.
function getOutputDpi() {
  return getOutputDpiBase(outputManager);
}

// Creates the high-resolution canvas for the final PNG.
// The preview reduction ratio is inverted here, so that drag amounts on the preview
// are converted into actual output pixels.
function generateOutput() {
  return generateOutputBase(outputManager);
}

// Downloads the most recently generated canvas if there is one,
// otherwise calls generateOutput() on the spot.
async function doDownload() {
  await doDownloadBase({
    debugTools,
    outputManager,
    pushDebugLog,
  });
}

// Copies the output PNG to the clipboard. Returns whether it succeeded.
async function doCopy() {
  return doCopyBase({
    debugTools,
    outputManager,
    pushDebugLog,
  });
}

// ----------------------------------------------------------------------------
// Initialization / reset
// ----------------------------------------------------------------------------

// Entry points for maintenance:
// - UI event wiring: bindEvents()
// - initial render and applying defaults: init()

// Resets the loaded and output state back to empty.
function resetApp() {
  pushDebugLog('app', 'reset app', {
    before: debugTools.getStateSummary(),
  });
  state.panels = [];
  ensurePanelSlots();
  selectionState.clearAllSelection();
  clearPanelMarks();
  state.annotationPreset = null;
  state.importNotice = null;
  invalidateGeneratedOutput();
  buildFigure();
  commitHistory();
  pushDebugLog('app', 'finished reset app', debugTools.getStateSummary());
}

// Registers all UI events at once.
// This is the entry point for adding shortcuts or settings later.
function bindEvents() {
  window.AppEvents.bind({
    $,
    DOM,
    annotationControls,
    bindOptionChipGroup,
    bindRangeFocusRelease,
    blurActiveEditor,
    buildFigure,
    commitHistory,
    debugTools,
    describeFiles,
    doCopy,
    doDownload,
    getPanelIndexFromClientPoint,
    getPanelSlotCount,
    hasVisibleFigure,
    interactions,
    loadFiles,
    loadFilesIntoPanel,
    loadFilesPrioritizingSelection,
    openFilePicker,
    pushDebugLog,
    redoHistory,
    refreshSelectionViews,
    renderer,
    resetApp,
    resetPendingFileInputAction,
    restorePanelOrder,
    scheduleHistoryCommit,
    selectionState,
    setDropActive,
    toggleSyncPanels,
    setViewScale,
    state,
    syncGapPxControls,
    undoHistory,
    updateLabelOptionsState,
    updateMmFromPx,
    updatePxFromMm,
  });
}

// Initial render at startup.
// In dependency order: build the UI -> apply defaults -> register events -> draw the panel list.
function init() {
  window.I18n.init();
  syncLanguageButtons();
  applyShortcutHints();
  renderCountButtons();
  buildLayoutButtons();
  syncSingleLabelOptions('A');
  syncGapPxControls();
  updatePxFromMm();
  updateLabelOptionsState();
  window.I18n.onChange(() => {
    syncLanguageButtons();
    applyShortcutHints();
    syncSingleLabelOptions(DOM.lblSingle?.value || 'A');
    updateLabelOptionsState();
    buildLayoutButtons();
    buildFigure();
  });
  bindEvents();
  buildFigure();
  commitHistory({ replace: true });
}

init();
