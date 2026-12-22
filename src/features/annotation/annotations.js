// ============================================================================
// Annotation helpers
// ============================================================================

window.Annotations = (() => {
  // The panel coordinate math is in src/core/panel_transform.js. Annotations only consume it.
  const {
    roundAnchor,
    getPanelRotation,
    setPanelRotation,
    rotatePanelPoint,
    getPanelImageRect,
    getPointAtPanelAnchor,
    getAnchorDeltaFromPanelDelta,
  } = window.PanelTransform;

  const DEFAULT_ARROWHEAD_WIDTH_SCALE = 0.12;
  const DEFAULT_ARROWHEAD_HEIGHT_SCALE = 0.095;
  const DEFAULT_ARROW_WIDTH_SCALE = 0.12;
  const DEFAULT_ARROW_HEIGHT_SCALE = 0.12;
  const DEFAULT_ARROW_HEAD_LENGTH_SCALE = 0.045;
  const DEFAULT_MASK_WIDTH_SCALE = 0.16;
  const DEFAULT_MASK_HEIGHT_SCALE = 0.05;
  const DEFAULT_ASTERISK_SCALE = 0.08;

  function getDefaultDimensions(type) {
    if (type === 'arrowhead') return { widthScale: DEFAULT_ARROWHEAD_WIDTH_SCALE, heightScale: DEFAULT_ARROWHEAD_HEIGHT_SCALE };
    if (type === 'arrow') return { widthScale: DEFAULT_ARROW_WIDTH_SCALE, heightScale: DEFAULT_ARROW_HEIGHT_SCALE };
    if (type === 'outline') return { widthScale: DEFAULT_MASK_WIDTH_SCALE, heightScale: DEFAULT_MASK_WIDTH_SCALE };
    if (type === 'asterisk') return { widthScale: DEFAULT_ASTERISK_SCALE, heightScale: DEFAULT_ASTERISK_SCALE };
    return { widthScale: DEFAULT_MASK_WIDTH_SCALE, heightScale: DEFAULT_MASK_HEIGHT_SCALE };
  }
  const OUTLINE_DASH_PATTERNS = {
    classic: [4, 2.4],
    long: [7, 3],
    dense: [2.4, 1.6],
    dot: [0.6, 2.2],
    dashdot: [5, 2.2, 0.8, 2.2],
  };

  function normalizeAnnotation(annotation) {
    if (typeof annotation.type !== 'string') annotation.type = 'arrowhead';
    if (typeof annotation.shape !== 'string') annotation.shape = 'ellipse';
    if (typeof annotation.angle !== 'number') annotation.angle = 0;
    if (typeof annotation.scale !== 'number') annotation.scale = 1;
    if (typeof annotation.size !== 'number') annotation.size = 0.026;
    if (typeof annotation.widthScale !== 'number') {
      if (annotation.type === 'arrowhead') {
        annotation.widthScale = +(DEFAULT_ARROWHEAD_WIDTH_SCALE * annotation.scale).toFixed(3);
      } else if (annotation.type === 'arrow') {
        annotation.widthScale = +(DEFAULT_ARROW_WIDTH_SCALE * annotation.scale).toFixed(3);
      } else {
        annotation.widthScale = DEFAULT_MASK_WIDTH_SCALE;
      }
    }
    if (typeof annotation.heightScale !== 'number') {
      if (annotation.type === 'arrowhead') {
        const legacyRatio = 0.68 + annotation.size * 4.2;
        annotation.heightScale = +(annotation.widthScale * legacyRatio).toFixed(3);
      } else if (annotation.type === 'arrow') {
        annotation.heightScale = +(DEFAULT_ARROW_HEIGHT_SCALE * annotation.scale).toFixed(3);
      } else {
        annotation.heightScale = DEFAULT_MASK_HEIGHT_SCALE;
      }
    }
    if (annotation.type === 'arrow' && typeof annotation.headLengthScale !== 'number') {
      annotation.headLengthScale = +(DEFAULT_ARROW_HEAD_LENGTH_SCALE * annotation.scale).toFixed(3);
    }
    if (typeof annotation.strokeWidthScale !== 'number') annotation.strokeWidthScale = 0.012;
    if (typeof annotation.lineStyle !== 'string') annotation.lineStyle = 'solid';
    if (typeof annotation.dashPattern !== 'string') annotation.dashPattern = 'classic';
  }

  function getArrowColor(value) {
    if (value === 'black') return '#000';
    if (value === 'yellow') return '#fbbf24';
    if (value === 'red') return '#ff4d4f';
    return '#fff';
  }

  function getAnnotationReferenceRect(panel, width, height) {
    if (!panel) {
      return {
        drawX: 0,
        drawY: 0,
        scaledWidth: width,
        scaledHeight: height,
        base: Math.min(width, height),
      };
    }

    const imageRect = getPanelImageRect(panel, width, height);
    return {
      ...imageRect,
      base: Math.min(imageRect.scaledWidth, imageRect.scaledHeight),
    };
  }

  function getArrowheadMetrics(annotation, base) {
    const totalWidth = Math.max(18, Math.round(base * annotation.widthScale));
    const totalHeight = Math.max(10, Math.round(base * annotation.heightScale));
    return {
      totalWidth,
      totalHeight,
      headWidth: totalHeight,
    };
  }

  function getMaskMetrics(annotation, base) {
    const totalWidth = Math.max(18, Math.round(base * annotation.widthScale));
    const totalHeight = Math.max(8, Math.round(base * annotation.heightScale));
    return {
      totalWidth,
      totalHeight,
      radius: 0,
    };
  }

  function getArrowMetrics(annotation, base) {
    const totalWidth = Math.max(24, Math.round(base * annotation.widthScale));
    const requestedHeight = Math.max(18, Math.round(base * annotation.heightScale));
    const maxHeadLength = Math.max(10, totalWidth - 12);
    const headLength = Math.max(8, Math.min(maxHeadLength, Math.round(base * annotation.headLengthScale)));
    const strokeWidth = Math.max(2, Math.round(base * annotation.strokeWidthScale));
    const headSpread = Math.max(7, Math.round(requestedHeight / 2));
    const shaftHalfHeight = Math.max(2, Math.min(Math.round(requestedHeight * 0.18), Math.round(headSpread * 0.42)));
    const totalHeight = Math.max(headSpread * 2, shaftHalfHeight * 2);

    return {
      totalWidth,
      totalHeight,
      headLength,
      headSpread,
      shaftHalfHeight,
      strokeWidth,
    };
  }

  function getOutlineMetrics(annotation, base) {
    const totalWidth = Math.max(18, Math.round(base * annotation.widthScale));
    const totalHeight = Math.max(18, Math.round(base * annotation.heightScale));
    const strokeWidth = Math.max(2, Math.round(base * annotation.strokeWidthScale));
    const radius = Math.max(2, Math.round(Math.min(totalWidth, totalHeight) * 0.08));

    return {
      totalWidth,
      totalHeight,
      strokeWidth,
      radius,
    };
  }

  // The asterisk has 6 spokes. Stroke width is proportional to symbol size, so zooming keeps the glyph weight.
  function getAsteriskMetrics(annotation, base) {
    const totalWidth = Math.max(12, Math.round(base * annotation.widthScale));
    const totalHeight = Math.max(12, Math.round(base * annotation.heightScale));
    const strokeWidth = Math.max(2, Math.round(Math.min(totalWidth, totalHeight) * 0.16));
    return {
      totalWidth,
      totalHeight,
      strokeWidth,
    };
  }

  // From the center to each spoke tip. Caps are round, so stop one radius short to stay within totalWidth / totalHeight.
  function getAsteriskSpokes(metrics) {
    const rx = Math.max(1, metrics.totalWidth / 2 - metrics.strokeWidth / 2);
    const ry = Math.max(1, metrics.totalHeight / 2 - metrics.strokeWidth / 2);
    return [90, 30, 150].map((degrees) => {
      const radians = (degrees * Math.PI) / 180;
      return {
        x: +(Math.cos(radians) * rx).toFixed(2),
        y: +(Math.sin(radians) * ry).toFixed(2),
      };
    });
  }

  // Only outlines and arrows have a line style (solid / dashed).
  function supportsLineStyle(type) {
    return type === 'outline' || type === 'arrow';
  }

  function getOutlineDashArray(annotation, strokeWidth = 1) {
    if (annotation.lineStyle !== 'dashed') return '';
    const multipliers = OUTLINE_DASH_PATTERNS[annotation.dashPattern] || OUTLINE_DASH_PATTERNS.classic;
    return multipliers.map((value) => +(value * strokeWidth).toFixed(2)).join(' ');
  }

  function getAnnotationMetrics(annotation, width, height, panel = null) {
    normalizeAnnotation(annotation);
    const referenceRect = getAnnotationReferenceRect(panel, width, height);
    let shapeMetrics;
    if (annotation.type === 'mask') shapeMetrics = getMaskMetrics(annotation, referenceRect.base);
    else if (annotation.type === 'arrow') shapeMetrics = getArrowMetrics(annotation, referenceRect.base);
    else if (annotation.type === 'outline') shapeMetrics = getOutlineMetrics(annotation, referenceRect.base);
    else if (annotation.type === 'asterisk') shapeMetrics = getAsteriskMetrics(annotation, referenceRect.base);
    else shapeMetrics = getArrowheadMetrics(annotation, referenceRect.base);
    const anchorPoint = getPointAtPanelAnchor(panel, width, height, annotation.x, annotation.y);
    const centerX = anchorPoint.x;
    const centerY = anchorPoint.y;
    // Annotation angles are image-relative. The on-screen direction is obtained by adding the panel tilt.
    const displayAngle = annotation.angle + getPanelRotation(panel);
    const angleRad = (displayAngle * Math.PI) / 180;
    const padding = annotation.type === 'outline' || annotation.type === 'arrow'
      ? shapeMetrics.strokeWidth
      : 0;
    const outerWidth = shapeMetrics.totalWidth + padding;
    const outerHeight = shapeMetrics.totalHeight + padding;
    const bboxWidth = Math.abs(outerWidth * Math.cos(angleRad)) + Math.abs(outerHeight * Math.sin(angleRad));
    const bboxHeight = Math.abs(outerWidth * Math.sin(angleRad)) + Math.abs(outerHeight * Math.cos(angleRad));
    const left = centerX - bboxWidth / 2;
    const top = centerY - bboxHeight / 2;

    return {
      centerX,
      centerY,
      left,
      top,
      outerWidth,
      outerHeight,
      bboxWidth,
      bboxHeight,
      angleRad,
      displayAngle,
      ...shapeMetrics,
    };
  }

  function offsetAnnotationWithPanelDelta(annotation, panel, width, height, deltaX, deltaY) {
    const anchorDelta = getAnchorDeltaFromPanelDelta(panel, width, height, deltaX, deltaY);
    annotation.x = roundAnchor(annotation.x + anchorDelta.x, annotation.x);
    annotation.y = roundAnchor(annotation.y + anchorDelta.y, annotation.y);
    return annotation;
  }

  // Keeps the on-screen appearance (size and direction) when an annotation is moved to another panel.
  // Size is a ratio of the "short side of the zoomed image" and angle is "image-relative", so carrying them
  // unchanged to a panel with a different image size or tilt makes scale and direction jump.
  // Rescale by the short-side ratio and rotate by the tilt difference so it looks the same on screen.
  function transferAnnotationAppearance(annotation, source, target) {
    normalizeAnnotation(annotation);
    const sourceBase = getAnnotationReferenceRect(source.panel, source.width, source.height).base;
    const targetBase = getAnnotationReferenceRect(target.panel, target.width, target.height).base;
    if (sourceBase > 0 && targetBase > 0 && sourceBase !== targetBase) {
      const ratio = sourceBase / targetBase;
      annotation.widthScale = +(annotation.widthScale * ratio).toFixed(3);
      annotation.heightScale = +(annotation.heightScale * ratio).toFixed(3);
      if (typeof annotation.headLengthScale === 'number') annotation.headLengthScale = +(annotation.headLengthScale * ratio).toFixed(3);
      annotation.strokeWidthScale = +(annotation.strokeWidthScale * ratio).toFixed(4);
    }
    const rotationDelta = getPanelRotation(source.panel) - getPanelRotation(target.panel);
    if (rotationDelta) annotation.angle = ((Math.round(annotation.angle + rotationDelta) % 360) + 360) % 360;
    return annotation;
  }

  function annotationFitsWithinPanel(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const epsilon = 0.01;
    return metrics.left >= -epsilon
      && metrics.top >= -epsilon
      && metrics.left + metrics.bboxWidth <= width + epsilon
      && metrics.top + metrics.bboxHeight <= height + epsilon;
  }

  function applyPanelTransform(panel, width, height, mutatePanel) {
    const previousPanelState = {
      scale: panel.scale,
      ox: panel.ox,
      oy: panel.oy,
      rotation: getPanelRotation(panel),
    };

    mutatePanel();

    const desiredPanelState = {
      scale: panel.scale,
      ox: panel.ox,
      oy: panel.oy,
      rotation: getPanelRotation(panel),
    };

    if (!Array.isArray(panel.arrows) || !panel.arrows.length) return;

    const setPanelState = (state) => {
      panel.scale = state.scale;
      panel.ox = state.ox;
      panel.oy = state.oy;
      panel.rotation = state.rotation;
    };
    const interpolateState = (ratio) => ({
      scale: previousPanelState.scale + (desiredPanelState.scale - previousPanelState.scale) * ratio,
      ox: previousPanelState.ox + (desiredPanelState.ox - previousPanelState.ox) * ratio,
      oy: previousPanelState.oy + (desiredPanelState.oy - previousPanelState.oy) * ratio,
      rotation: previousPanelState.rotation + (desiredPanelState.rotation - previousPanelState.rotation) * ratio,
    });
    const annotationsFit = () => panel.arrows.every((annotation) => annotationFitsWithinPanel(annotation, width, height, panel));

    if (annotationsFit()) return;

    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) / 2;
      const state = interpolateState(mid);
      setPanelState(state);
      if (annotationsFit()) low = mid;
      else high = mid;
    }

    const constrainedState = interpolateState(low);
    setPanelState(constrainedState);
  }

  // Returns to the as-imported appearance. Annotations are not removed and keep following the image.
  // Returns true only when something changed, so the caller can avoid useless redraws and history.
  function resetPanelTransform(panel, width, height) {
    if (!panel) return false;
    if (panel.scale === 1 && panel.ox === 0 && panel.oy === 0 && getPanelRotation(panel) === 0) return false;

    applyPanelTransform(panel, width, height, () => {
      panel.scale = 1;
      panel.ox = 0;
      panel.oy = 0;
      setPanelRotation(panel, 0);
    });
    return true;
  }

  function clampAnnotationPosition(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const referenceRect = getAnnotationReferenceRect(panel, width, height);
    const minCenterX = metrics.bboxWidth / 2;
    const maxCenterX = Math.max(minCenterX, width - metrics.bboxWidth / 2);
    const minCenterY = metrics.bboxHeight / 2;
    const maxCenterY = Math.max(minCenterY, height - metrics.bboxHeight / 2);
    const clampedCenterX = Math.max(minCenterX, Math.min(maxCenterX, metrics.centerX));
    const clampedCenterY = Math.max(minCenterY, Math.min(maxCenterY, metrics.centerY));

    const localCenter = rotatePanelPoint(panel, width, height, clampedCenterX, clampedCenterY, -1);

    annotation.x = referenceRect.scaledWidth
      ? roundAnchor((localCenter.x - referenceRect.drawX) / referenceRect.scaledWidth, annotation.x)
      : annotation.x;
    annotation.y = referenceRect.scaledHeight
      ? roundAnchor((localCenter.y - referenceRect.drawY) / referenceRect.scaledHeight, annotation.y)
      : annotation.y;
  }

  function buildArrowheadSvgMarkup(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);

    return `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})"><polygon class="annotation-hit" points="${metrics.totalWidth / 2},0 ${-metrics.totalWidth / 2},${-metrics.headWidth / 2} ${-metrics.totalWidth / 2},${metrics.headWidth / 2}" fill="${color}" stroke="none"/></g></svg>`;
  }

  function buildMaskSvgMarkup(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);

    return `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})"><rect class="annotation-hit" x="${-metrics.totalWidth / 2}" y="${-metrics.totalHeight / 2}" width="${metrics.totalWidth}" height="${metrics.totalHeight}" rx="${metrics.radius}" ry="${metrics.radius}" fill="${color}"/></g></svg>`;
  }

  function buildArrowSvgMarkup(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);
    const points = [
      `${-metrics.totalWidth / 2},${-metrics.shaftHalfHeight}`,
      `${metrics.totalWidth / 2 - metrics.headLength},${-metrics.shaftHalfHeight}`,
      `${metrics.totalWidth / 2 - metrics.headLength},${-metrics.headSpread}`,
      `${metrics.totalWidth / 2},0`,
      `${metrics.totalWidth / 2 - metrics.headLength},${metrics.headSpread}`,
      `${metrics.totalWidth / 2 - metrics.headLength},${metrics.shaftHalfHeight}`,
      `${-metrics.totalWidth / 2},${metrics.shaftHalfHeight}`,
    ].join(' ');
    const hitRect = `<rect class="annotation-hit" x="${-metrics.totalWidth / 2}" y="${-metrics.totalHeight / 2}" width="${metrics.totalWidth}" height="${metrics.totalHeight}" fill="rgba(0,0,0,0.001)"/>`;
    const svgOpen = `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})">`;

    if (annotation.lineStyle === 'dashed') {
      const shaft = getArrowDashedShaft(annotation, metrics);
      const headPoints = [
        `${shaft.headBaseX},${-metrics.headSpread}`,
        `${metrics.totalWidth / 2},0`,
        `${shaft.headBaseX},${metrics.headSpread}`,
      ].join(' ');
      return `${svgOpen}${hitRect}<line x1="${shaft.headBaseX}" y1="0" x2="${shaft.tailX}" y2="0" stroke="${color}" stroke-width="${shaft.thickness}" stroke-dasharray="${shaft.dashArray.join(' ')}"/><polygon points="${headPoints}" fill="${color}" stroke="none"/></g></svg>`;
    }

    return `${svgOpen}${hitRect}<polygon points="${points}" fill="${color}" stroke="none"/></g></svg>`;
  }

  // Dashed arrows draw the shaft from the head base toward the tail: the dashes start touching the head and the
  // cut-off end falls at the tail. The period follows shaft thickness, capped so even short thick arrows get 3.
  function getArrowDashedShaft(annotation, metrics) {
    const thickness = metrics.shaftHalfHeight * 2;
    const headBaseX = metrics.totalWidth / 2 - metrics.headLength;
    const tailX = -metrics.totalWidth / 2;
    const multipliers = OUTLINE_DASH_PATTERNS[annotation.dashPattern] || OUTLINE_DASH_PATTERNS.classic;
    const period = multipliers.reduce((sum, value) => sum + value, 0);
    const unit = Math.min(thickness, (headBaseX - tailX) / (period * 3));
    return {
      headBaseX,
      tailX,
      thickness,
      dashArray: getOutlineDashArray(annotation, unit).split(' ').filter(Boolean).map(Number),
    };
  }

  function buildAsteriskSvgMarkup(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);
    const lines = getAsteriskSpokes(metrics)
      .map((spoke) => `<line x1="${-spoke.x}" y1="${-spoke.y}" x2="${spoke.x}" y2="${spoke.y}"/>`)
      .join('');

    return `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})"><rect class="annotation-hit" x="${-metrics.totalWidth / 2}" y="${-metrics.totalHeight / 2}" width="${metrics.totalWidth}" height="${metrics.totalHeight}" fill="rgba(0,0,0,0.001)"/><g stroke="${color}" stroke-width="${metrics.strokeWidth}" stroke-linecap="round">${lines}</g></g></svg>`;
  }

  function buildOutlineSvgMarkup(annotation, width, height, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);
    const dashArray = getOutlineDashArray(annotation, metrics.strokeWidth);
    const dashAttr = dashArray ? ` stroke-dasharray="${dashArray}"` : '';
    const common = `fill="none" stroke="${color}" stroke-width="${metrics.strokeWidth}"${dashAttr}`;
    const hitStrokeWidth = Math.max(metrics.strokeWidth + 14, 18);
    const hitCommon = `class="annotation-hit" fill="rgba(0,0,0,0.001)" stroke="rgba(0,0,0,0.001)" stroke-width="${hitStrokeWidth}"`;

    if (annotation.shape === 'rect') {
      return `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})"><rect x="${-metrics.totalWidth / 2}" y="${-metrics.totalHeight / 2}" width="${metrics.totalWidth}" height="${metrics.totalHeight}" rx="${metrics.radius}" ry="${metrics.radius}" ${hitCommon} stroke-linejoin="round"/><rect x="${-metrics.totalWidth / 2}" y="${-metrics.totalHeight / 2}" width="${metrics.totalWidth}" height="${metrics.totalHeight}" rx="${metrics.radius}" ry="${metrics.radius}" ${common} stroke-linejoin="round"/></g></svg>`;
    }

    return `<svg width="${metrics.outerWidth}" height="${metrics.outerHeight}" viewBox="0 0 ${metrics.outerWidth} ${metrics.outerHeight}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" shape-rendering="geometricPrecision"><g transform="translate(${metrics.outerWidth / 2} ${metrics.outerHeight / 2})"><ellipse cx="0" cy="0" rx="${metrics.totalWidth / 2}" ry="${metrics.totalHeight / 2}" ${hitCommon}/><ellipse cx="0" cy="0" rx="${metrics.totalWidth / 2}" ry="${metrics.totalHeight / 2}" ${common}/></g></svg>`;
  }

  function buildAnnotationSvgMarkup(annotation, width, height, panel = null) {
    if (annotation.type === 'mask') return buildMaskSvgMarkup(annotation, width, height, panel);
    if (annotation.type === 'arrow') return buildArrowSvgMarkup(annotation, width, height, panel);
    if (annotation.type === 'outline') return buildOutlineSvgMarkup(annotation, width, height, panel);
    if (annotation.type === 'asterisk') return buildAsteriskSvgMarkup(annotation, width, height, panel);
    return buildArrowheadSvgMarkup(annotation, width, height, panel);
  }

  function createArrowheadPath(metrics) {
    const path = new Path2D();
    path.moveTo(metrics.totalWidth / 2, 0);
    path.lineTo(-metrics.totalWidth / 2, -metrics.headWidth / 2);
    path.lineTo(-metrics.totalWidth / 2, metrics.headWidth / 2);
    path.closePath();
    return path;
  }

  // The mask (fill) and the rectangle outline (stroke) share one rounded rect. The caller chooses fill or stroke.
  function createRoundedRectPath(metrics) {
    return new Path2D(`M ${-metrics.totalWidth / 2 + metrics.radius} ${-metrics.totalHeight / 2}
      H ${metrics.totalWidth / 2 - metrics.radius}
      Q ${metrics.totalWidth / 2} ${-metrics.totalHeight / 2} ${metrics.totalWidth / 2} ${-metrics.totalHeight / 2 + metrics.radius}
      V ${metrics.totalHeight / 2 - metrics.radius}
      Q ${metrics.totalWidth / 2} ${metrics.totalHeight / 2} ${metrics.totalWidth / 2 - metrics.radius} ${metrics.totalHeight / 2}
      H ${-metrics.totalWidth / 2 + metrics.radius}
      Q ${-metrics.totalWidth / 2} ${metrics.totalHeight / 2} ${-metrics.totalWidth / 2} ${metrics.totalHeight / 2 - metrics.radius}
      V ${-metrics.totalHeight / 2 + metrics.radius}
      Q ${-metrics.totalWidth / 2} ${-metrics.totalHeight / 2} ${-metrics.totalWidth / 2 + metrics.radius} ${-metrics.totalHeight / 2}
      Z`);
  }

  function createArrowPath(metrics) {
    const path = new Path2D();
    path.moveTo(-metrics.totalWidth / 2, -metrics.shaftHalfHeight);
    path.lineTo(metrics.totalWidth / 2 - metrics.headLength, -metrics.shaftHalfHeight);
    path.lineTo(metrics.totalWidth / 2 - metrics.headLength, -metrics.headSpread);
    path.lineTo(metrics.totalWidth / 2, 0);
    path.lineTo(metrics.totalWidth / 2 - metrics.headLength, metrics.headSpread);
    path.lineTo(metrics.totalWidth / 2 - metrics.headLength, metrics.shaftHalfHeight);
    path.lineTo(-metrics.totalWidth / 2, metrics.shaftHalfHeight);
    path.closePath();
    return path;
  }

  function drawAnnotationOnCanvas(context, annotation, width, height, offsetX = 0, offsetY = 0, panel = null) {
    const metrics = getAnnotationMetrics(annotation, width, height, panel);
    const color = getArrowColor(annotation.color);

    context.save();
    context.fillStyle = color;
    context.translate(offsetX + metrics.centerX, offsetY + metrics.centerY);
    context.rotate(metrics.angleRad);

    if (annotation.type === 'mask') {
      context.fill(createRoundedRectPath(metrics));
    } else if (annotation.type === 'arrow' && annotation.lineStyle === 'dashed') {
      const shaft = getArrowDashedShaft(annotation, metrics);
      context.strokeStyle = color;
      context.lineWidth = shaft.thickness;
      context.lineCap = 'butt';
      context.setLineDash(shaft.dashArray);
      context.beginPath();
      context.moveTo(shaft.headBaseX, 0);
      context.lineTo(shaft.tailX, 0);
      context.stroke();
      context.setLineDash([]);
      const headPath = new Path2D();
      headPath.moveTo(shaft.headBaseX, -metrics.headSpread);
      headPath.lineTo(metrics.totalWidth / 2, 0);
      headPath.lineTo(shaft.headBaseX, metrics.headSpread);
      headPath.closePath();
      context.fill(headPath);
    } else if (annotation.type === 'arrow') {
      context.fill(createArrowPath(metrics));
    } else if (annotation.type === 'asterisk') {
      context.strokeStyle = color;
      context.lineWidth = metrics.strokeWidth;
      context.lineCap = 'round';
      context.beginPath();
      getAsteriskSpokes(metrics).forEach((spoke) => {
        context.moveTo(-spoke.x, -spoke.y);
        context.lineTo(spoke.x, spoke.y);
      });
      context.stroke();
    } else if (annotation.type === 'outline') {
      context.strokeStyle = color;
      context.lineWidth = metrics.strokeWidth;
      context.setLineDash(getOutlineDashArray(annotation, metrics.strokeWidth).split(' ').filter(Boolean).map(Number));
      if (annotation.shape === 'rect') {
        context.stroke(createRoundedRectPath(metrics));
      } else {
        context.beginPath();
        context.ellipse(0, 0, metrics.totalWidth / 2, metrics.totalHeight / 2, 0, 0, Math.PI * 2);
        context.stroke();
      }
      context.setLineDash([]);
    } else {
      const arrowPath = createArrowheadPath(metrics);
      context.fill(arrowPath);
    }

    context.restore();
  }

  return {
    normalizeAnnotation,
    getAnnotationMetrics,
    offsetAnnotationWithPanelDelta,
    applyPanelTransform,
    resetPanelTransform,
    annotationFitsWithinPanel,
    transferAnnotationAppearance,
    clampAnnotationPosition,
    buildAnnotationSvgMarkup,
    drawAnnotationOnCanvas,
    getOutlineDashArray,
    supportsLineStyle,
    getDefaultDimensions,
  };
})();
