// ============================================================================
// Annotation state helpers
// ============================================================================

window.AnnotationState = (() => {
  function getSelectedArrow(state, getSelectedPanel) {
    const panel = getSelectedPanel();
    if (!panel || !Array.isArray(panel.arrows)) return null;
    const annotation = panel.arrows.find((candidate) => candidate.id === state.selectedArrowId) || null;
    if (annotation) window.Annotations.normalizeAnnotation(annotation);
    return annotation;
  }

  function getReferenceAnnotation(panel, selectedArrowId, type) {
    if (!panel || !Array.isArray(panel.arrows)) return null;

    const selectedArrow = panel.arrows.find((candidate) => candidate.id === selectedArrowId) || null;
    if (selectedArrow?.type === type) {
      window.Annotations.normalizeAnnotation(selectedArrow);
      return selectedArrow;
    }

    for (let i = panel.arrows.length - 1; i >= 0; i -= 1) {
      const annotation = panel.arrows[i];
      if (annotation?.type !== type) continue;
      window.Annotations.normalizeAnnotation(annotation);
      return annotation;
    }

    return null;
  }

  function cloneAnnotationData(annotation) {
    window.Annotations.normalizeAnnotation(annotation);
    return {
      id: annotation.id,
      x: annotation.x,
      y: annotation.y,
      type: annotation.type,
      shape: annotation.shape,
      angle: annotation.angle,
      scale: annotation.scale,
      color: annotation.color,
      size: annotation.size,
      widthScale: annotation.widthScale,
      heightScale: annotation.heightScale,
      headLengthScale: annotation.headLengthScale,
      strokeWidthScale: annotation.strokeWidthScale,
      lineStyle: annotation.lineStyle,
      dashPattern: annotation.dashPattern,
    };
  }

  function cloneAnnotationStyle(annotation) {
    const data = cloneAnnotationData(annotation);
    delete data.id;
    delete data.x;
    delete data.y;
    return data;
  }

  function normalizeAngle(angle) {
    const value = Number.isFinite(angle) ? angle : 0;
    return +(((value % 360) + 360) % 360).toFixed(1);
  }

  function createAnnotation({
    color,
    heightScale,
    headLengthScale,
    inheritReferenceSize = true,
    initialX = 0.5,
    initialY = 0.5,
    panelRotation = 0,
    referenceArrowhead,
    shape,
    strokeWidthScale,
    lineStyle,
    dashPattern,
    style,
    type,
    widthScale,
  }) {
    const normalizedStyle = style ? { ...style } : null;
    if (normalizedStyle) window.Annotations.normalizeAnnotation(normalizedStyle);

    return {
      id: `arrow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: initialX,
      y: initialY,
      type,
      shape: normalizedStyle?.shape ?? shape,
      // angle is image-relative (display adds the panel tilt). The default direction should be horizontal on
      // screen, so with no annotation to refer to, start from the angle that cancels the panel tilt.
      angle: normalizedStyle?.angle ?? referenceArrowhead?.angle ?? normalizeAngle(-panelRotation),
      scale: normalizedStyle?.scale ?? referenceArrowhead?.scale ?? 1,
      color: normalizedStyle?.color ?? color,
      size: normalizedStyle?.size ?? 0.026,
      widthScale: normalizedStyle?.widthScale ?? (inheritReferenceSize ? referenceArrowhead?.widthScale : undefined) ?? widthScale,
      heightScale: normalizedStyle?.heightScale ?? (inheritReferenceSize ? referenceArrowhead?.heightScale : undefined) ?? heightScale,
      headLengthScale: normalizedStyle?.headLengthScale ?? (inheritReferenceSize ? referenceArrowhead?.headLengthScale : undefined) ?? headLengthScale,
      strokeWidthScale: normalizedStyle?.strokeWidthScale ?? strokeWidthScale,
      lineStyle: normalizedStyle?.lineStyle ?? lineStyle ?? 'solid',
      dashPattern: normalizedStyle?.dashPattern ?? dashPattern ?? 'classic',
    };
  }

  return {
    cloneAnnotationData,
    cloneAnnotationStyle,
    createAnnotation,
    getReferenceAnnotation,
    getSelectedArrow,
  };
})();
