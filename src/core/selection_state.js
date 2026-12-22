// ============================================================================
// Selection state helpers
// ============================================================================

window.SelectionState = (() => {
  function create(state) {
    function setSelectedPanel(index) {
      state.selected = typeof index === 'number' ? index : -1;
    }

    function setSelectedArrow(arrowId) {
      state.selectedArrowId = arrowId;
    }

    function clearSelectedArrow() {
      state.selectedArrowId = null;
    }

    function clearAllSelection() {
      state.selected = -1;
      state.selectedArrowId = null;
    }

    function restore({ selected, selectedArrowId, count }) {
      const maxIndex = Math.max(-1, count - 1);
      state.selected = Math.max(-1, Math.min(selected, maxIndex));
      state.selectedArrowId = selectedArrowId;
    }

    function getSelectedPanelIndex() {
      return typeof state.selected === 'number' ? state.selected : -1;
    }

    function getSelectedArrowId() {
      return state.selectedArrowId || null;
    }

    function hasSelectedPanel(count) {
      const index = getSelectedPanelIndex();
      return index >= 0 && index < count;
    }

    function sanitize({ count, getPanelAt }) {
      const maxIndex = Math.max(-1, count - 1);
      state.selected = Math.max(-1, Math.min(getSelectedPanelIndex(), maxIndex));

      if (!state.selectedArrowId) return false;
      if (typeof getPanelAt !== 'function' || state.selected < 0) {
        state.selectedArrowId = null;
        return true;
      }

      const panel = getPanelAt(state.selected);
      if (!panel || !Array.isArray(panel.arrows) || !panel.arrows.some((arrow) => arrow.id === state.selectedArrowId)) {
        state.selectedArrowId = null;
        return true;
      }

      return false;
    }

    return {
      clearAllSelection,
      clearSelectedArrow,
      getSelectedArrowId,
      getSelectedPanelIndex,
      hasSelectedPanel,
      restore,
      sanitize,
      setSelectedArrow,
      setSelectedPanel,
    };
  }

  return {
    create,
  };
})();
