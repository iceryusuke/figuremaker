// ============================================================================
// App state helpers
// ----------------------------------------------------------------------------
// Separates the initial state definition from `app.js`,
// so that the app shell can concentrate on using and wiring the state.
// ============================================================================

window.AppState = (() => {
  function createInitialState() {
    return {
      count: 1,
      layout: null,
      panels: [],
      selected: -1,
      selectedArrowId: null,
      // Marks used only for reordering. Kept separate from `selected`.
      // Annotation selection, panel reset, delete and arrow-key movement still look only at the single
      // `selected` panel, so existing operations are not affected.
      markedPanels: [],
      annotationPreset: null,
      importNotice: null,
      pendingFileInputTargetIndex: -1,
      pendingFileInputReplace: false,
      prevScale: 1,
      viewScale: 1,
      // Mode that keeps position, zoom and tilt aligned across panels. Not included in history (treated like selection)
      syncPanels: false,
    };
  }

  return {
    createInitialState,
  };
})();
