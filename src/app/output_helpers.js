// ============================================================================
// App output helpers
// ----------------------------------------------------------------------------
// Splits out the thin wrappers around output that remained in `app.js`.
// The actual output work is left to `AppOutput`, reducing the app shell's responsibilities.
// ============================================================================

window.AppOutputHelpers = (() => {
  function getOutputDpi(outputManager) {
    return outputManager.getOutputDpi();
  }

  function generateOutput(outputManager) {
    return outputManager.generateOutput();
  }

  async function doDownload({ debugTools, outputManager, pushDebugLog }) {
    pushDebugLog('export', 'start export', debugTools.getStateSummary());
    await outputManager.doDownload();
    pushDebugLog('export', 'finished export', debugTools.getStateSummary());
  }

  async function doCopy({ debugTools, outputManager, pushDebugLog }) {
    pushDebugLog('export', 'start copy to clipboard', debugTools.getStateSummary());
    const copied = await outputManager.doCopy();
    pushDebugLog('export', 'finished copy to clipboard', { copied });
    return copied;
  }

  return {
    doCopy,
    doDownload,
    generateOutput,
    getOutputDpi,
  };
})();
