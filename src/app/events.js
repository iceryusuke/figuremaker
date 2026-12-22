// ============================================================================
// App event binding helpers
// ----------------------------------------------------------------------------
// Registration of UI events is split out of app.js to separate responsibilities.
// No logic changes; the bindEvents function was moved as is.
// ============================================================================

window.AppEvents = (() => {
  function bind(config) {
    const {
      $,
      DOM,
      annotationControls,
      bindOptionChipGroup,
      bindRangeFocusRelease,
      blurActiveEditor,
      buildFigure,
      commitHistory,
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
      refreshSelectionViews,
      renderer,
      resetApp,
      resetPendingFileInputAction,
      restorePanelOrder,
      redoHistory,
      scheduleHistoryCommit,
      selectionState,
      setDropActive,
      setViewScale,
      toggleSyncPanels,
      state,
      syncGapPxControls,
      undoHistory,
      updateLabelOptionsState,
      updateMmFromPx,
      updatePxFromMm,
    } = config;

    // Local state for tracking drag hover.
    let lastDragHoverPanelIndex = -2;

    config.debugTools.bindWindowEvents();
    bindOptionChipGroup(DOM.lblFontPicker, DOM.lblFont);
    bindOptionChipGroup(DOM.lblColorPicker, DOM.lblColor);
    bindOptionChipGroup(DOM.lblSizePicker, DOM.lblSize);
    bindOptionChipGroup(DOM.lblPosPicker, DOM.lblPos);
    bindOptionChipGroup(DOM.bgColorPicker, DOM.bgColor);
    bindOptionChipGroup(DOM.dpiPicker, DOM.dpiSel);
    bindOptionChipGroup(DOM.fmtPicker, DOM.fmtSel);
    // The format does not change the figure, so no redraw or history is needed. Only update the export button text.
    DOM.fmtSel.addEventListener('change', () => {
      const key = DOM.fmtSel.value === 'jpeg' ? 'header.exportJpeg' : 'header.exportPng';
      DOM.exportBtnLabel.setAttribute('data-i18n', key);
      DOM.exportBtnLabel.textContent = window.I18n.t(key);
    });
    DOM.langEnBtn.addEventListener('click', () => window.I18n.setLanguage('en'));
    DOM.langJaBtn.addEventListener('click', () => window.I18n.setLanguage('ja'));
    DOM.stageZoom.addEventListener('input', () => {
      setViewScale((parseInt(DOM.stageZoom.value, 10) || 100) / 100);
    });
    bindRangeFocusRelease(DOM.stageZoom);
    DOM.stageZoomReset.addEventListener('click', () => {
      setViewScale(1);
      commitHistory();
    });
    DOM.mmW.addEventListener('input', () => {
      updatePxFromMm();
      if (hasVisibleFigure()) buildFigure();
      scheduleHistoryCommit();
    });
    DOM.dpiSel.addEventListener('change', () => {
      updatePxFromMm();
      if (hasVisibleFigure()) buildFigure();
      commitHistory();
    });
    DOM.pxW.addEventListener('change', () => {
      updateMmFromPx();
      if (hasVisibleFigure()) buildFigure();
      commitHistory();
    });

    // The color under "Display" is a bulk change: per-panel colors are discarded and all panels use the new color
    // (registered before the common handler below, so they are cleared before the redraw)
    DOM.lblColor.addEventListener('change', () => {
      state.panels.forEach((panel) => {
        if (panel) delete panel.labelColor;
      });
    });

    ['bgColor', 'showLabel', 'lblColor', 'lblSize', 'lblPos', 'lblFont'].forEach((id) => {
      $(id).addEventListener('change', () => {
        if (hasVisibleFigure()) buildFigure();
        commitHistory();
      });
    });

    DOM.gapPx.addEventListener('input', () => {
      syncGapPxControls(DOM.gapPx.value);
      if (hasVisibleFigure()) buildFigure();
      scheduleHistoryCommit();
    });
    bindRangeFocusRelease(DOM.gapPx);
    DOM.gapPx.addEventListener('change', () => {
      syncGapPxControls(DOM.gapPx.value);
      if (hasVisibleFigure()) buildFigure();
      commitHistory();
    });
    DOM.gapPxInput.addEventListener('input', () => {
      syncGapPxControls(DOM.gapPxInput.value);
      if (hasVisibleFigure()) buildFigure();
      scheduleHistoryCommit();
    });
    DOM.gapPxInput.addEventListener('change', () => {
      syncGapPxControls(DOM.gapPxInput.value);
      if (hasVisibleFigure()) buildFigure();
      commitHistory();
    });

    DOM.showLabel.addEventListener('change', updateLabelOptionsState);
    DOM.lblSingle.addEventListener('change', () => {
      if (hasVisibleFigure()) buildFigure();
      commitHistory();
    });
    DOM.addBtn.addEventListener('click', () => openFilePicker());
    DOM.emptyAddBtn.addEventListener('click', () => openFilePicker());
    annotationControls.bindEvents();
    DOM.fileInput.addEventListener('change', (event) => {
      const files = event.target.files;
      const pendingTargetIndex = state.pendingFileInputTargetIndex;
      const pendingReplace = state.pendingFileInputReplace;
      const selectedPanelIsEmpty = state.selected >= 0 && state.selected < getPanelSlotCount() && !state.panels[state.selected];
      resetPendingFileInputAction();

      if (pendingReplace && pendingTargetIndex >= 0 && pendingTargetIndex < getPanelSlotCount()) {
        loadFilesIntoPanel(files, pendingTargetIndex);
      } else if (selectedPanelIsEmpty) {
        loadFilesPrioritizingSelection(files, state.selected);
      } else {
        loadFiles(files);
      }
      window.RuntimeBridge.clearFileSelection(DOM.fileInput);
    });

    DOM.exportBtn.addEventListener('click', doDownload);

    // The copy result is shown by temporarily replacing the button label, restored after a while.
    let copyFeedbackTimer = null;
    DOM.copyBtn.addEventListener('click', async () => {
      if (DOM.copyBtn.disabled) return;
      DOM.copyBtn.disabled = true;
      const copied = await doCopy();
      DOM.copyBtn.disabled = false;

      const label = DOM.copyBtn.querySelector('.out-btn-copy-label');
      if (!label) return;
      // On failure, append the error name (so it can be diagnosed from the screen on machines where DevTools is hard to open)
      const copyError = copied ? '' : window.RuntimeBridge.getLastCopyError();
      label.textContent = window.I18n.t(copied ? 'export.copied' : 'export.copyFailed') + (copyError ? ` (${copyError})` : '');
      if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = setTimeout(() => {
        label.textContent = window.I18n.t('export.copyClipboard');
        copyFeedbackTimer = null;
      }, 1600);
    });

    DOM.resetBtn.addEventListener('click', resetApp);
    DOM.syncBtn.addEventListener('click', toggleSyncPanels);
    DOM.resetOrderBtn.addEventListener('click', restorePanelOrder);
    DOM.undoBtn.addEventListener('click', undoHistory);
    DOM.redoBtn.addEventListener('click', redoHistory);

    DOM.canvasArea.addEventListener('dragenter', (event) => {
      if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
      event.preventDefault();
      setDropActive(true);
      lastDragHoverPanelIndex = -2;
      pushDebugLog('dnd', 'dragenter on canvas area', {
        selectedPanel: state.selected,
      });
    });
    DOM.canvasArea.addEventListener('dragover', (event) => {
      if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
      event.preventDefault();
      setDropActive(true);
      const hoverPanelIndex = getPanelIndexFromClientPoint(event.clientX, event.clientY);
      if (hoverPanelIndex !== lastDragHoverPanelIndex) {
        pushDebugLog('dnd', 'hover panel changed during dragover', {
          clientX: event.clientX,
          clientY: event.clientY,
          hoverPanelIndex,
          selectedPanel: state.selected,
        });
        lastDragHoverPanelIndex = hoverPanelIndex;
      }
      if (hoverPanelIndex >= 0 && state.selected !== hoverPanelIndex) renderer.previewPanelSelection(hoverPanelIndex);
    });
    DOM.canvasArea.addEventListener('dragleave', (event) => {
      if (DOM.canvasArea.contains(event.relatedTarget)) return;
      setDropActive(false);
      lastDragHoverPanelIndex = -2;
      pushDebugLog('dnd', 'dragleave from canvas area');
    });
    DOM.canvasArea.addEventListener('drop', (event) => {
      if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
      event.preventDefault();
      event.stopPropagation();
      setDropActive(false);
      const files = window.PanelIO.extractImageFilesFromDataTransfer(event.dataTransfer);
      if (!files.length) return;
      const hoverPanelIndex = getPanelIndexFromClientPoint(event.clientX, event.clientY);
      pushDebugLog('dnd', 'drop on canvas area', {
        clientX: event.clientX,
        clientY: event.clientY,
        files: describeFiles(files),
        hoverPanelIndex,
        selectedPanel: state.selected,
      });
      lastDragHoverPanelIndex = -2;
      if (hoverPanelIndex >= 0) loadFilesIntoPanel(files, hoverPanelIndex);
      else loadFiles(files);
    });
    DOM.canvasArea.addEventListener('click', (event) => {
      if (event.target !== DOM.canvasArea && event.target !== DOM.figWrap) return;
      blurActiveEditor();
      selectionState.clearAllSelection();
      refreshSelectionViews();
    });
    interactions.bindGlobalEvents();
  }

  return {
    bind,
  };
})();
