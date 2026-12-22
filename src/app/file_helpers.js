// ============================================================================
// App file helpers
// ----------------------------------------------------------------------------
// Splits out the thin wrappers around file loading that remained in `app.js`.
// Loading itself is left to `AppFileLoader`; only the relay on the app shell side is tidied up.
// ============================================================================

window.AppFileHelpers = (() => {
  function describeFiles(fileList) {
    return Array.from(fileList || []).map((file) => file?.name || '(unnamed)');
  }

  async function loadFiles({ debugTools, fileList, fileLoader, panelIO, pushDebugLog }) {
    pushDebugLog('file', 'load files into next empty slots', {
      files: describeFiles(panelIO.extractImageFiles(fileList)),
      before: debugTools.getStateSummary(),
    });
    await fileLoader.loadFiles(fileList);
    pushDebugLog('file', 'finished loading files into next empty slots', debugTools.getStateSummary());
  }

  async function loadFilesPrioritizingSelection({
    debugTools,
    fileList,
    fileLoader,
    panelIO,
    preferredIndex,
    pushDebugLog,
  }) {
    pushDebugLog('file', 'load files prioritizing selection', {
      preferredIndex,
      files: describeFiles(panelIO.extractImageFiles(fileList)),
      before: debugTools.getStateSummary(),
    });
    await fileLoader.loadFilesPrioritizingSelection(fileList, preferredIndex);
    pushDebugLog('file', 'finished loading files prioritizing selection', debugTools.getStateSummary());
  }

  async function loadFilesIntoPanel({
    debugTools,
    fileList,
    fileLoader,
    panelIO,
    pushDebugLog,
    targetIndex,
  }) {
    pushDebugLog('file', 'load files into panel', {
      targetIndex,
      files: describeFiles(panelIO.extractImageFiles(fileList)),
      before: debugTools.getStateSummary(),
    });
    await fileLoader.loadFilesIntoPanel(fileList, targetIndex);
    pushDebugLog('file', 'finished loading files into panel', debugTools.getStateSummary());
  }

  return {
    describeFiles,
    loadFiles,
    loadFilesIntoPanel,
    loadFilesPrioritizingSelection,
  };
})();
