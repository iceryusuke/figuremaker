// ============================================================================
// Panel transform helpers
// ============================================================================
// Coordinate math for panel (image) zoom, position and tilt. Knows nothing about annotations.
// The "screen point <-> image-relative anchor" conversion that keeps annotations on the image lives here too.

window.PanelTransform = (() => {
  const MIN_PANEL_ROTATION = -90;
  const MAX_PANEL_ROTATION = 90;

  // Anchors (0-1, image-relative) are rounded to 4 decimals. Annotations use the same rounding.
  function roundAnchor(value, fallback = 0.5) {
    return Number.isFinite(value) ? +value.toFixed(4) : fallback;
  }

  function getPanelRotation(panel) {
    const rotation = panel && typeof panel.rotation === 'number' ? panel.rotation : 0;
    return Number.isFinite(rotation) ? rotation : 0;
  }

  // Rotates a vector by the panel rotation.
  // direction = 1: image-relative -> screen; -1: the inverse.
  function rotatePanelVector(panel, deltaX, deltaY, direction = 1) {
    const rotation = getPanelRotation(panel);
    if (!rotation) return { x: deltaX, y: deltaY };
    const angleRad = ((rotation * Math.PI) / 180) * direction;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    return {
      x: (deltaX * cos) - (deltaY * sin),
      y: (deltaX * sin) + (deltaY * cos),
    };
  }

  // The rotation axis is the center of the panel frame, so a centered region of interest does not drift.
  function rotatePanelPoint(panel, width, height, pointX, pointY, direction = 1) {
    const rotation = getPanelRotation(panel);
    if (!rotation) return { x: pointX, y: pointY };
    const centerX = width / 2;
    const centerY = height / 2;
    const rotated = rotatePanelVector(panel, pointX - centerX, pointY - centerY, direction);
    return { x: centerX + rotated.x, y: centerY + rotated.y };
  }

  // Converts a drag amount on screen into an offset in the unrotated image frame.
  function getPanelOffsetDeltaFromScreenDelta(panel, deltaX, deltaY) {
    return rotatePanelVector(panel, deltaX, deltaY, -1);
  }

  function setPanelRotation(panel, nextRotation) {
    if (!panel || !Number.isFinite(nextRotation)) return;
    const clamped = Math.max(MIN_PANEL_ROTATION, Math.min(MAX_PANEL_ROTATION, nextRotation));
    panel.rotation = +clamped.toFixed(1);
  }

  function getPanelImageRect(panel, width, height) {
    const baseScale = Math.max(width / panel.w, height / panel.h);
    const imageScale = baseScale * panel.scale;
    const scaledWidth = panel.w * imageScale;
    const scaledHeight = panel.h * imageScale;
    const drawX = (width - scaledWidth) / 2 + panel.ox;
    const drawY = (height - scaledHeight) / 2 + panel.oy;

    return {
      drawX,
      drawY,
      imageScale,
      scaledHeight,
      scaledWidth,
    };
  }

  // How much of the output DPI's detail the image content drawn in the frame actually has.
  // One source pixel is stretched to imageScale output pixels, so effective DPI is output DPI / imageScale.
  // Idea from: effective resolution in DesignCraft crates/engine/src/cmd/preflight.rs (https://github.com/storytold/designcraft@dcce40f). Written from scratch, no code copied
  function getEffectiveDpi(panel, width, height, dpi) {
    return dpi / getPanelImageRect(panel, width, height).imageScale;
  }

  function getPanelAnchorAtPoint(panel, width, height, pointX, pointY) {
    const imageRect = getPanelImageRect(panel, width, height);
    const local = rotatePanelPoint(panel, width, height, pointX, pointY, -1);
    return {
      x: imageRect.scaledWidth ? roundAnchor((local.x - imageRect.drawX) / imageRect.scaledWidth) : 0.5,
      y: imageRect.scaledHeight ? roundAnchor((local.y - imageRect.drawY) / imageRect.scaledHeight) : 0.5,
    };
  }

  function getPointAtPanelAnchor(panel, width, height, anchorX, anchorY) {
    const imageRect = panel
      ? getPanelImageRect(panel, width, height)
      : { drawX: 0, drawY: 0, scaledWidth: width, scaledHeight: height };
    const localX = imageRect.drawX + (anchorX * imageRect.scaledWidth);
    const localY = imageRect.drawY + (anchorY * imageRect.scaledHeight);
    return rotatePanelPoint(panel, width, height, localX, localY, 1);
  }

  function getAnchorDeltaFromPanelDelta(panel, width, height, deltaX, deltaY) {
    const imageRect = panel
      ? getPanelImageRect(panel, width, height)
      : { scaledWidth: width, scaledHeight: height };
    const local = rotatePanelVector(panel, deltaX, deltaY, -1);
    return {
      x: imageRect.scaledWidth ? local.x / imageRect.scaledWidth : 0,
      y: imageRect.scaledHeight ? local.y / imageRect.scaledHeight : 0,
    };
  }

  function scalePanelOffsets(panel, scaleX, scaleY = scaleX) {
    if (!panel) return;
    panel.ox = +(panel.ox * scaleX).toFixed(4);
    panel.oy = +(panel.oy * scaleY).toFixed(4);
  }

  function clonePanelForDisplayRect(panel, sourceWidth, sourceHeight, targetWidth, targetHeight) {
    if (!panel || sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) return panel;
    return {
      ...panel,
      ox: +(panel.ox * (targetWidth / sourceWidth)).toFixed(4),
      oy: +(panel.oy * (targetHeight / sourceHeight)).toFixed(4),
    };
  }

  function setPanelScaleFromCenter(panel, nextScale) {
    if (!panel || !(nextScale > 0)) return;
    const previousScale = panel.scale > 0 ? panel.scale : 1;
    const scaleRatio = nextScale / previousScale;
    panel.scale = nextScale;
    if (Math.abs(scaleRatio - 1) < 0.0000001) return;
    scalePanelOffsets(panel, scaleRatio);
  }

  function syncPanelToRectChange(panel, previousWidth, previousHeight, nextWidth, nextHeight) {
    if (!panel || previousWidth <= 0 || previousHeight <= 0 || nextWidth <= 0 || nextHeight <= 0) return;
    scalePanelOffsets(panel, nextWidth / previousWidth, nextHeight / previousHeight);
  }

  return {
    roundAnchor,
    getPanelRotation,
    setPanelRotation,
    rotatePanelPoint,
    getPanelOffsetDeltaFromScreenDelta,
    getPanelImageRect,
    getEffectiveDpi,
    getPanelAnchorAtPoint,
    getPointAtPanelAnchor,
    getAnchorDeltaFromPanelDelta,
    setPanelScaleFromCenter,
    clonePanelForDisplayRect,
    syncPanelToRectChange,
  };
})();
