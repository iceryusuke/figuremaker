// ============================================================================
// App selection helpers
// ----------------------------------------------------------------------------
// Splits out the small selection helpers that remained in the app shell.
// Handles keeping the selection state consistent and fetching the selected annotation.
// ============================================================================

window.AppSelectionHelpers = (() => {
  function getSelectedArrow({ getPanelSlotCount, getSelectedPanel, selectionState, state }) {
    selectionState.sanitize({
      count: getPanelSlotCount(),
      getPanelAt: (index) => state.panels[index] || null,
    });
    return window.AnnotationState.getSelectedArrow(state, getSelectedPanel);
  }

  function getReferenceAnnotation({ state }, panel, type) {
    return window.AnnotationState.getReferenceAnnotation(panel, state.selectedArrowId, type);
  }

  function updateAnnotationPreset({ state }, annotation) {
    state.annotationPreset = annotation ? window.AnnotationState.cloneAnnotationStyle(annotation) : state.annotationPreset;
  }

  function getActiveArrowIdFromDom() {
    const activeArrowElement = document.querySelector('.parrow.active');
    if (activeArrowElement?.dataset.arrowId) return activeArrowElement.dataset.arrowId;
    return null;
  }

  function syncArrowSelectionFromDom({ getSelectedArrow, refreshSelectionViews, selectionState }) {
    const activeArrowId = getActiveArrowIdFromDom();
    if (!activeArrowId) return null;
    selectionState.setSelectedArrow(activeArrowId);
    refreshSelectionViews({ renderPanels: false, renderArrows: false });
    return getSelectedArrow();
  }

  function sanitizeSelectionState({
    getPanelSlotCount,
    refreshSelectionViews,
    renderer,
    selectionState,
    state,
  }) {
    const changed = selectionState.sanitize({
      count: getPanelSlotCount(),
      getPanelAt: (index) => state.panels[index] || null,
    });

    if (changed && renderer) {
      refreshSelectionViews({ renderPanels: false });
    }

    return changed;
  }

  return {
    getSelectedArrow,
    getReferenceAnnotation,
    sanitizeSelectionState,
    syncArrowSelectionFromDom,
    updateAnnotationPreset,
  };
})();
