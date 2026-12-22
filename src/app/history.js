// ============================================================================
// App history helpers
// ----------------------------------------------------------------------------
// Splits the history wiring out of the app shell and handles the connection to
// `HistoryManager` and the updating of the UI buttons together.
// ============================================================================

window.AppHistory = (() => {
  function create({ DOM, applySnapshot, captureSnapshot, invalidateGeneratedOutput }) {
    let manager;

    function updateButtons() {
      DOM.undoBtn.disabled = !manager.canUndo();
      DOM.redoBtn.disabled = !manager.canRedo();
    }

    // Selection (which panel, which annotation) and the "style for the next annotation" do not count as a step.
    // If they did, merely clicking somewhere after Undo would push a new step and Redo would be lost.
    // They are still kept in each step, so Undo reselects what was selected at that time.
    //
    // Image data URLs (several MB each) are also excluded from the comparison. They change only when an image
    // is loaded anew, yet were stringified in full on every comparison (40 ms per step with 9 large photos).
    // Loading again changes the serial number importSeq, so image differences are counted by that.
    // The snapshot of each step keeps src as it is, so Undo never loses an image.
    function serializeSnapshot({ selected, selectedArrowId, annotationPreset, panels, ...edits }) {
      return JSON.stringify({
        ...edits,
        panels: panels.map((panel) => (panel ? { ...panel, src: undefined } : null)),
      });
    }

    manager = window.HistoryManager.create({
      applySnapshot,
      captureSnapshot,
      invalidateGeneratedOutput,
      serializeSnapshot,
      updateHistoryButtons: updateButtons,
    });

    return {
      manager,
      applyPopState: (event) => manager.applyPopState(event),
      commit: (options) => manager.commit(options),
      flush: () => manager.flush(),
      redo: () => manager.redo(),
      schedule: () => manager.schedule(),
      undo: () => manager.undo(),
      updateButtons,
    };
  }

  return {
    create,
  };
})();
