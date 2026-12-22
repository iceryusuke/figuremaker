// ============================================================================
// App snapshot helpers
// ============================================================================

window.AppSnapshot = (() => {
  // Panel positions (ox / oy) are held in preview pixels while being moved.
  // Those values depend on the stage zoom and window width, so if stored in history as they are,
  // an Undo after changing the zoom would restore a different position.
  // History keeps output pixels (value divided by the zoom) and multiplies by the current zoom when applying.
  // Rounding to 2 decimals keeps the string unchanged when the same figure is merely viewed at another zoom.
  function toOutputOffset(displayOffset, prevScale) {
    return +(displayOffset / prevScale).toFixed(2);
  }

  function clonePanelData(panel, prevScale) {
    return {
      name: panel.name,
      w: panel.w,
      h: panel.h,
      src: panel.src,
      // The import order (the value "restore the original order" looks at). Dropping it would lose it on Undo
      importSeq: panel.importSeq,
      importSlot: panel.importSlot,
      colorMode: panel.colorMode,
      scale: panel.scale,
      ox: toOutputOffset(panel.ox, prevScale),
      oy: toOutputOffset(panel.oy, prevScale),
      rotation: window.PanelTransform.getPanelRotation(panel),
      // Unset (follow the global color) stays undefined. JSON drops it, so the string does not change
      labelColor: panel.labelColor,
      arrows: Array.isArray(panel.arrows) ? panel.arrows.map(window.AnnotationState.cloneAnnotationData) : [],
    };
  }

  function hydratePanelAtScale(panelData, prevScale) {
    const panel = window.PanelIO.hydratePanel(panelData);
    // Do not round. Rounding would make a snapshot retaken right after applying differ from the original
    panel.ox = panelData.ox * prevScale;
    panel.oy = panelData.oy * prevScale;
    return panel;
  }

  function capture({ DOM, state }) {
    const prevScale = state.prevScale > 0 ? state.prevScale : 1;
    return {
      count: state.count,
      layoutId: state.layout?.id || null,
      selected: state.selected,
      selectedArrowId: state.selectedArrowId,
      annotationPreset: state.annotationPreset ? { ...state.annotationPreset } : null,
      panels: state.panels.map((panel) => (panel ? clonePanelData(panel, prevScale) : null)),
      controls: {
        dpiSel: DOM.dpiSel.value,
        mmW: DOM.mmW.value,
        pxW: DOM.pxW.value,
        gapPx: DOM.gapPx.value,
        bgColor: DOM.bgColor.value,
        showLabel: DOM.showLabel.checked,
        lblColor: DOM.lblColor.value,
        lblSize: DOM.lblSize.value,
        lblPos: DOM.lblPos.value,
        lblSingle: DOM.lblSingle.value,
        lblFont: DOM.lblFont.value,
        annotationType: DOM.annotationType.value,
        outlineShape: DOM.outlineShape.value,
        arrowColor: DOM.arrowColor.value,
        outlineLineStyle: DOM.outlineLineStyle.value,
        outlineDashPattern: DOM.outlineDashPattern.value,
      },
    };
  }

  function apply({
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
  }) {
    DOM.dpiSel.value = snapshot.controls.dpiSel;
    DOM.mmW.value = snapshot.controls.mmW;
    DOM.pxW.value = snapshot.controls.pxW;
    DOM.gapPx.value = snapshot.controls.gapPx;
    if (DOM.gapPxInput) DOM.gapPxInput.value = snapshot.controls.gapPx;
    DOM.bgColor.value = snapshot.controls.bgColor;
    DOM.showLabel.checked = snapshot.controls.showLabel;
    DOM.lblColor.value = snapshot.controls.lblColor;
    DOM.lblSize.value = snapshot.controls.lblSize;
    DOM.lblPos.value = snapshot.controls.lblPos;
    if (typeof syncSingleLabelOptions === 'function') syncSingleLabelOptions(snapshot.controls.lblSingle || 'A');
    DOM.lblFont.value = snapshot.controls.lblFont;
    DOM.annotationType.value = snapshot.controls.annotationType;
    DOM.outlineShape.value = snapshot.controls.outlineShape;
    DOM.arrowColor.value = snapshot.controls.arrowColor;
    DOM.outlineLineStyle.value = snapshot.controls.outlineLineStyle || 'solid';
    DOM.outlineDashPattern.value = snapshot.controls.outlineDashPattern || 'classic';

    state.count = snapshot.count;
    state.layout = getLayouts(snapshot.count).find((layout) => layout.id === snapshot.layoutId) || getLayouts(snapshot.count)[0];
    // Positions are stored in output pixels. Convert them to the current preview scale here;
    // if the layout change moves the scale, the following buildFigure recalculates them.
    const prevScale = state.prevScale > 0 ? state.prevScale : 1;
    state.panels = snapshot.panels.map((panelData) => (panelData ? hydratePanelAtScale(panelData, prevScale) : null));
    ensurePanelSlots();
    state.selected = Math.max(-1, Math.min(snapshot.selected, state.count - 1));
    state.selectedArrowId = snapshot.selectedArrowId;
    state.annotationPreset = snapshot.annotationPreset ? { ...snapshot.annotationPreset } : null;

    updateLabelOptionsState();
    renderCountButtons();
    buildLayoutButtons();
    invalidateGeneratedOutput();
    buildFigure();
  }

  return {
    apply,
    capture,
  };
})();
