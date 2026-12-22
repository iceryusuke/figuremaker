// ============================================================================
// History manager helpers
// ============================================================================

window.HistoryManager = (() => {
  const HISTORY_STATE_KEY = 'figureMakerHistoryIndex';

  // `serializeSnapshot` decides what change counts as one step. If omitted, every field is compared.
  // Each step keeps the whole snapshot, so fields excluded from the comparison are restored by Undo too.
  function create({
    captureSnapshot,
    applySnapshot,
    invalidateGeneratedOutput,
    updateHistoryButtons,
    serializeSnapshot = (snapshot) => JSON.stringify(snapshot),
  }) {
    const historyState = {
      entries: [],
      index: -1,
      currentSerialized: '',
      isApplying: false,
      debounceTimer: null,
    };

    function commit({ replace = false } = {}) {
      if (historyState.isApplying) return;

      const snapshot = captureSnapshot();
      const serialized = serializeSnapshot(snapshot);
      if (!replace && serialized === historyState.currentSerialized) return;

      invalidateGeneratedOutput();

      if (replace || historyState.index === -1) {
        historyState.entries = [{ snapshot, serialized }];
        historyState.index = 0;
        historyState.currentSerialized = serialized;
        window.history.replaceState({ [HISTORY_STATE_KEY]: 0 }, '', window.location.href);
        updateHistoryButtons(historyState);
        return;
      }

      if (historyState.index < historyState.entries.length - 1) {
        historyState.entries = historyState.entries.slice(0, historyState.index + 1);
      }

      historyState.entries.push({ snapshot, serialized });
      historyState.index = historyState.entries.length - 1;
      historyState.currentSerialized = serialized;
      window.history.pushState({ [HISTORY_STATE_KEY]: historyState.index }, '', window.location.href);
      updateHistoryButtons(historyState);
    }

    function schedule() {
      if (historyState.isApplying) return;
      clearTimeout(historyState.debounceTimer);
      historyState.debounceTimer = setTimeout(() => {
        historyState.debounceTimer = null;
        commit();
      }, 220);
    }

    // Commit a pending delayed commit now, without waiting. Does nothing if none is pending.
    // Call right before entering a provisional state (e.g. a live preview arrangement during reorder). If the
    // pending commit fired during that state, the provisional state would be recorded in history as a step.
    function flush() {
      if (!historyState.debounceTimer) return;
      clearTimeout(historyState.debounceTimer);
      historyState.debounceTimer = null;
      commit();
    }

    function canUndo() {
      return historyState.index > 0;
    }

    function canRedo() {
      return historyState.index < historyState.entries.length - 1;
    }

    function undo() {
      if (!canUndo()) return;
      window.history.back();
    }

    function redo() {
      if (!canRedo()) return;
      window.history.forward();
    }

    function applyPopState(event) {
      const index = event.state?.[HISTORY_STATE_KEY];
      if (typeof index !== 'number') return;
      const entry = historyState.entries[index];
      if (!entry) return;

      historyState.index = index;
      historyState.isApplying = true;
      applySnapshot(entry.snapshot);
      historyState.isApplying = false;
      // Set the comparison baseline to the "applied result". Applying a snapshot can change values slightly
      // due to display concerns (e.g. positions are recalculated for the preview scale), and with the stored
      // string the next commit would see a "change" and Redo would be lost.
      historyState.currentSerialized = serializeSnapshot(captureSnapshot());
      updateHistoryButtons(historyState);
    }

    return {
      applyPopState,
      canRedo,
      canUndo,
      commit,
      flush,
      getState: () => historyState,
      isApplying: () => historyState.isApplying,
      redo,
      schedule,
      undo,
    };
  }

  return {
    create,
  };
})();
