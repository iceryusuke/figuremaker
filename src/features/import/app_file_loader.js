// ============================================================================
// App file loader helpers
// ============================================================================

window.AppFileLoader = (() => {
  function create(config) {
    async function loadPanelsFromFiles(fileList, limit, skippedReason) {
      const importableFiles = window.PanelIO.extractImageFiles(fileList);
      const files = importableFiles.slice(0, Math.max(0, limit));
      // Files over the limit are not loaded. Don't drop them silently: report the count and reason.
      const skippedCount = importableFiles.length - files.length;

      // Start reading (FileReader) and image decoding for all files at once instead of one by one.
      // One by one took 0.75 s for 9 large photos; in parallel less than half (measured in a simulation).
      // Results come back in file order; unreadable ones become null and the reason is counted.
      const loaded = await Promise.all(files.map(async (file) => {
        try {
          const { src } = await window.PanelIO.readFileForImport(file);
          return await window.PanelIO.createPanelFromFile(file, src);
        } catch (error) {
          return null;
        }
      }));

      const panels = [];
      const failedFileNames = [];
      loaded.forEach((panel, index) => {
        if (!panel) {
          failedFileNames.push(files[index].name || window.I18n.t('images.fallbackFileName'));
          return;
        }
        // "Import order" is the file order, not completion order (reads run in parallel, so they finish out of order)
        panel.importSeq = window.PanelIO.nextImportSeq();
        panels.push(panel);
      });

      // Only notify about things the user can act on (failed to read / did not fit).
      // The number of TIFFs converted to PNG used to be shown, but it only counted that one load, stayed at
      // "1" when added one at a time, and there was nothing to do about it, so it was removed.
      const notice = failedFileNames.length > 0 || skippedCount > 0
        ? {
          failedImageCount: failedFileNames.length,
          skippedCount,
          skippedReason: skippedCount > 0 ? skippedReason : null,
        }
        : null;

      return {
        notice,
        panels,
      };
    }

    function loadPanelsIntoSlots(panels, indexes) {
      config.ensurePanelSlots();
      panels.forEach((panel, index) => {
        const targetIndex = indexes[index];
        if (!panel || targetIndex == null) return;
        // Where "restore the original order" returns to. Remember the placed position, not the import order (importSeq)
        panel.importSlot = targetIndex;
        config.state.panels[targetIndex] = panel;
      });
    }

    async function loadFiles(fileList) {
      const remainingSlots = config.getPanelSlotCount() - config.getFilledPanelCount();
      const { panels, notice } = await loadPanelsFromFiles(fileList, remainingSlots, 'noSlot');
      config.setImportNotice(notice);
      if (!panels.length) return;

      const targetIndexes = getPreferredEmptySlotOrder(-1).slice(0, panels.length);
      loadPanelsIntoSlots(panels, targetIndexes);

      config.buildFigure();
      config.commitHistory();
    }

    function getPreferredEmptySlotOrder(preferredIndex = -1) {
      const slots = [];

      if (preferredIndex >= 0 && preferredIndex < config.getPanelSlotCount() && !config.state.panels[preferredIndex]) {
        slots.push(preferredIndex);
      }

      for (let i = 0; i < config.getPanelSlotCount(); i += 1) {
        if (i === preferredIndex || config.state.panels[i]) continue;
        slots.push(i);
      }

      return slots;
    }

    async function loadFilesPrioritizingSelection(fileList, preferredIndex) {
      const targetIndexes = getPreferredEmptySlotOrder(preferredIndex);
      const { panels, notice } = await loadPanelsFromFiles(fileList, targetIndexes.length, 'noSlot');
      config.setImportNotice(notice);
      if (!panels.length) return;

      loadPanelsIntoSlots(panels, targetIndexes);
      config.selectionState.setSelectedPanel(targetIndexes[0] ?? config.state.selected);
      config.selectionState.clearSelectedArrow();
      config.buildFigure();
      config.commitHistory();
    }

    async function loadFilesIntoPanel(fileList, targetIndex) {
      if (targetIndex < 0 || targetIndex >= config.getPanelSlotCount()) return;

      const { panels, notice } = await loadPanelsFromFiles(fileList, 1, 'singleTarget');
      config.setImportNotice(notice);
      const [panel] = panels;
      if (!panel) return;

      config.ensurePanelSlots();
      panel.importSlot = targetIndex;
      config.state.panels[targetIndex] = panel;
      config.selectionState.setSelectedPanel(targetIndex);
      config.selectionState.clearSelectedArrow();
      config.buildFigure();
      config.commitHistory();
    }

    return {
      getPreferredEmptySlotOrder,
      loadFiles,
      loadFilesIntoPanel,
      loadFilesPrioritizingSelection,
    };
  }

  return {
    create,
  };
})();
