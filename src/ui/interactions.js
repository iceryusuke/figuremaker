// ============================================================================
// Interaction helpers
// ============================================================================

window.EditorInteractions = (() => {
  function create(config) {
    const dragState = {
      active: false,
      canvas: null,
      overlay: null,
      panel: null,
      panelIndex: -1,
      startX: 0,
      startY: 0,
      originX: 0,
      originY: 0,
      width: 0,
      height: 0,
    };

    const arrowDragState = {
      active: false,
      overlay: null,
      arrow: null,
      panel: null,
      mode: 'move',
      panelIndex: -1,
      startX: 0,
      startY: 0,
      originX: 0,
      originY: 0,
      originAngle: 0,
      originScale: 1,
      originSize: 0.026,
      originWidthScale: 0.28,
      originHeightScale: 0.08,
      originHeadLengthScale: 0.09,
      startLocalX: 0,
      startLocalY: 0,
      startPointerAngle: 0,
      // Offset from the annotation centre to the grab point (screen px), to keep it when moving to another panel
      grabOffsetX: 0,
      grabOffsetY: 0,
      onSelectPanel: null,
      onSelectArrow: null,
      width: 0,
      height: 0,
    };

    function startDragging(event, overlay, canvas, panel, panelIndex, width, height, onSelectPanel) {
      event.preventDefault();
      dragState.active = true;
      dragState.canvas = canvas;
      dragState.overlay = overlay;
      dragState.panel = panel;
      dragState.panelIndex = panelIndex;
      dragState.startX = event.clientX;
      dragState.startY = event.clientY;
      dragState.originX = panel.ox;
      dragState.originY = panel.oy;
      dragState.width = width;
      dragState.height = height;
      canvas.classList.add('grabbing');
      if (overlay) overlay.classList.add('grabbing');
      document.body.classList.add('panel-grabbing');
      onSelectPanel(panelIndex);
    }

    function stopDragging() {
      if (!dragState.active) return;
      dragState.active = false;
      if (dragState.canvas) dragState.canvas.classList.remove('grabbing');
      if (dragState.overlay) dragState.overlay.classList.remove('grabbing');
      document.body.classList.remove('panel-grabbing');
      dragState.canvas = null;
      dragState.overlay = null;
      dragState.panel = null;
      dragState.panelIndex = -1;
    }

    function transformPanelAnnotations(panel, width, height, mutatePanel) {
      window.Annotations.applyPanelTransform(panel, width, height, mutatePanel);
    }

    function stopArrowDragging() {
      if (!arrowDragState.active) return;
      arrowDragState.active = false;
      if (arrowDragState.overlay) arrowDragState.overlay.classList.remove('dragging');
      config.refreshAfterArrowTransform();
      arrowDragState.overlay = null;
      arrowDragState.arrow = null;
      arrowDragState.panel = null;
      arrowDragState.mode = 'move';
      arrowDragState.panelIndex = -1;
      arrowDragState.onSelectPanel = null;
      arrowDragState.onSelectArrow = null;
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function normalizeAngleDelta(delta) {
      let normalized = delta;
      while (normalized > 180) normalized -= 360;
      while (normalized < -180) normalized += 360;
      return normalized;
    }

    function toLocalCoordinates(clientX, clientY, arrow, panel) {
      const bounds = arrowDragState.overlay.getBoundingClientRect();
      const dx = clientX - (bounds.left + bounds.width / 2);
      const dy = clientY - (bounds.top + bounds.height / 2);
      // The on-screen direction is the annotation angle plus the panel tilt; the resize axes follow it too.
      const angleRad = ((arrow.angle + window.PanelTransform.getPanelRotation(panel)) * Math.PI) / 180;
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);

      return {
        x: dx * cos + dy * sin,
        y: -dx * sin + dy * cos,
      };
    }

    function refreshArrowOverlay() {
      if (!arrowDragState.overlay || !arrowDragState.arrow) return;
      config.updateArrowElement(
        arrowDragState.overlay,
        arrowDragState.arrow,
        arrowDragState.panel,
        arrowDragState.width,
        arrowDragState.height
      );
      config.syncSelectedAnnotationControls(arrowDragState.arrow);
    }

    function startArrowInteraction(event, arrowEl, arrow, panel, panelIndex, width, height, mode, onSelectPanel, onSelectArrow) {
      event.preventDefault();
      event.stopPropagation();
      arrowDragState.active = true;
      arrowDragState.overlay = arrowEl;
      arrowDragState.arrow = arrow;
      arrowDragState.panel = panel;
      arrowDragState.mode = mode;
      arrowDragState.panelIndex = panelIndex;
      arrowDragState.startX = event.clientX;
      arrowDragState.startY = event.clientY;
      arrowDragState.originX = arrow.x;
      arrowDragState.originY = arrow.y;
      arrowDragState.originAngle = arrow.angle;
      arrowDragState.originScale = arrow.scale;
      arrowDragState.originSize = arrow.size;
      arrowDragState.originWidthScale = arrow.widthScale;
      arrowDragState.originHeightScale = arrow.heightScale;
      arrowDragState.originHeadLengthScale = arrow.headLengthScale;
      arrowDragState.width = width;
      arrowDragState.height = height;
      const initialLocal = toLocalCoordinates(event.clientX, event.clientY, arrow, panel);
      arrowDragState.startLocalX = initialLocal.x;
      arrowDragState.startLocalY = initialLocal.y;
      const bounds = arrowEl.getBoundingClientRect();
      const centerX = bounds.left + bounds.width / 2;
      const centerY = bounds.top + bounds.height / 2;
      arrowDragState.grabOffsetX = event.clientX - centerX;
      arrowDragState.grabOffsetY = event.clientY - centerY;
      arrowDragState.onSelectPanel = onSelectPanel;
      arrowDragState.onSelectArrow = onSelectArrow;
      if (mode === 'rotate') {
        arrowDragState.startPointerAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * (180 / Math.PI);
      }
      arrowEl.classList.add('dragging');
      onSelectPanel(panelIndex);
      onSelectArrow(arrow.id);
    }

    // Moves the annotation being dragged to another panel under the pointer.
    // It is removed from the source panel's arrows and added to the destination's, and its centre is
    // converted to an anchor relative to the destination image so the grab point stays under the pointer.
    // Size and direction are also re-expressed against the destination image so they look unchanged on screen.
    // After the move, dragging is confined to that panel by clampAnnotationPosition as usual
    // (this function is the only way to cross panels).
    function transferDraggedAnnotation(event, target) {
      const annotation = arrowDragState.arrow;
      const source = arrowDragState.panel;
      const arrowLayer = target.overlay.querySelector('.arrow-layer');
      if (!arrowLayer) return;

      source.arrows = source.arrows.filter((candidate) => candidate.id !== annotation.id);
      window.Annotations.transferAnnotationAppearance(
        annotation,
        { panel: source, width: arrowDragState.width, height: arrowDragState.height },
        { panel: target.panel, width: target.width, height: target.height }
      );
      if (!Array.isArray(target.panel.arrows)) target.panel.arrows = [];
      target.panel.arrows.push(annotation);
      arrowLayer.appendChild(arrowDragState.overlay);

      const bounds = target.overlay.getBoundingClientRect();
      const centerX = event.clientX - arrowDragState.grabOffsetX - bounds.left - target.overlay.clientLeft;
      const centerY = event.clientY - arrowDragState.grabOffsetY - bounds.top - target.overlay.clientTop;
      const anchor = window.PanelTransform.getPanelAnchorAtPoint(target.panel, target.width, target.height, centerX, centerY);
      annotation.x = anchor.x;
      annotation.y = anchor.y;

      arrowDragState.panel = target.panel;
      arrowDragState.panelIndex = target.panelIndex;
      arrowDragState.width = target.width;
      arrowDragState.height = target.height;
      arrowDragState.startX = event.clientX;
      arrowDragState.startY = event.clientY;
      arrowDragState.originX = annotation.x;
      arrowDragState.originY = annotation.y;

      arrowDragState.onSelectPanel(target.panelIndex);
      arrowDragState.onSelectArrow(annotation.id);
    }

    function bindPanelInteractions({ overlay, canvas, panel, panelIndex, width, height, onSelectPanel }) {
      overlay.classList.add('draggable-panel');
      canvas.addEventListener('mousedown', (event) => {
        startDragging(event, overlay, canvas, panel, panelIndex, width, height, onSelectPanel);
      });

      overlay.addEventListener('wheel', (event) => {
        if (!config.isPanelSelected(panelIndex)) return;
        if (event.target.closest('.pctrl')) return;
        event.preventDefault();
        const delta = event.deltaY < 0 ? 0.05 : -0.05;
        transformPanelAnnotations(panel, width, height, () => {
          const nextScale = Math.max(0.1, Math.min(config.MAX_PANEL_IMAGE_SCALE, +(panel.scale + delta).toFixed(2)));
          window.PanelTransform.setPanelScaleFromCenter(panel, nextScale);
        });

        const slider = overlay.querySelector('.pcslider-zoom');
        const label = overlay.querySelector('.pclbl-zoom');
        if (slider) {
          slider.value = panel.scale;
          window.Renderer.syncZoomThumb(slider, panel.scale);
        }
        if (label) label.textContent = `${Math.round(panel.scale * 100)}%`;

        config.drawPanel(canvas, panel, width, height);
        config.refreshPanelOverlay(overlay, panel, panelIndex, width, height);
        config.updateSelectedPanelInfo(panelIndex, panel);
        config.propagatePanelTransform(panelIndex);
        config.scheduleHistoryCommit();
      }, { passive: false });

      canvas.style.cursor = 'grab';
    }

    function bindArrowInteractions({ arrowEl, arrow, panel, panelIndex, width, height, onSelectPanel, onSelectArrow }) {
      arrowEl.addEventListener('mousedown', (event) => {
        const action = event.target.closest('[data-action]')?.dataset.action || '';
        if (action) {
          event.preventDefault();
          event.stopPropagation();
          onSelectPanel(panelIndex);
          onSelectArrow(arrow.id);
          if (action === 'delete') config.removeSelectedItem();
          else if (action === 'duplicate') config.duplicateSelectedArrow();
          return;
        }
        const handle = event.target.closest('[data-handle]')?.dataset.handle || 'move';
        startArrowInteraction(event, arrowEl, arrow, panel, panelIndex, width, height, handle, onSelectPanel, onSelectArrow);
      });

      arrowEl.addEventListener('click', (event) => {
        if (event.target.closest('[data-action]')) {
          event.stopPropagation();
          return;
        }
        event.stopPropagation();
        onSelectPanel(panelIndex);
        onSelectArrow(arrow.id);
      });
    }

    function bindGlobalEvents() {
      window.addEventListener('mousemove', (event) => {
        if (!dragState.active || !dragState.panel) return;
        // Convert the on-screen drag distance into pre-rotation image coordinates before adding it.
        // Otherwise, on a tilted panel the image moves in a different direction from the pointer.
        const offsetDelta = window.PanelTransform.getPanelOffsetDeltaFromScreenDelta(
          dragState.panel,
          event.clientX - dragState.startX,
          event.clientY - dragState.startY
        );
        transformPanelAnnotations(dragState.panel, dragState.width, dragState.height, () => {
          dragState.panel.ox = dragState.originX + offsetDelta.x;
          dragState.panel.oy = dragState.originY + offsetDelta.y;
        });
        config.drawPanel(dragState.canvas, dragState.panel, dragState.width, dragState.height);
        if (dragState.overlay) {
          config.refreshPanelOverlay(
            dragState.overlay,
            dragState.panel,
            dragState.panelIndex,
            dragState.width,
            dragState.height
          );
        }
        config.propagatePanelTransform(dragState.panelIndex);
      });

      window.addEventListener('mousemove', (event) => {
        if (!arrowDragState.active || !arrowDragState.arrow || !arrowDragState.overlay) return;
        const annotation = arrowDragState.arrow;

        if (arrowDragState.mode === 'move') {
          const target = config.getAnnotationDropTarget(event.clientX, event.clientY);
          if (target && target.panelIndex !== arrowDragState.panelIndex) {
            transferDraggedAnnotation(event, target);
          }
          const anchorDelta = window.PanelTransform.getAnchorDeltaFromPanelDelta(
            arrowDragState.panel,
            arrowDragState.width,
            arrowDragState.height,
            event.clientX - arrowDragState.startX,
            event.clientY - arrowDragState.startY
          );
          annotation.x = +(arrowDragState.originX + anchorDelta.x).toFixed(4);
          annotation.y = +(arrowDragState.originY + anchorDelta.y).toFixed(4);
          window.Annotations.clampAnnotationPosition(annotation, arrowDragState.width, arrowDragState.height, arrowDragState.panel);
          refreshArrowOverlay();
          return;
        }

        if (arrowDragState.mode === 'rotate') {
          const bounds = arrowDragState.overlay.getBoundingClientRect();
          const centerX = bounds.left + bounds.width / 2;
          const centerY = bounds.top + bounds.height / 2;
          const pointerAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * (180 / Math.PI);
          const delta = normalizeAngleDelta(pointerAngle - arrowDragState.startPointerAngle);
          annotation.angle = (Math.round(arrowDragState.originAngle + delta) + 360) % 360;
          window.Annotations.clampAnnotationPosition(annotation, arrowDragState.width, arrowDragState.height, arrowDragState.panel);
          refreshArrowOverlay();
          return;
        }

        const local = toLocalCoordinates(event.clientX, event.clientY, annotation, arrowDragState.panel);
        const imageRect = window.PanelTransform.getPanelImageRect(
          arrowDragState.panel,
          arrowDragState.width,
          arrowDragState.height
        );
        const base = Math.max(1, Math.min(imageRect.scaledWidth, imageRect.scaledHeight));
        // Sizes are stored as ratios of the zoomed image's short side. With fixed lower bounds, the more a
        // panel is zoomed the larger the on-screen minimum gets ("it will not get any smaller"). So apply
        // the same compensation as at creation (divide by the panel zoom) to the bounds too. The minimum
        // on-screen pixel size is still enforced by the floors in the metrics.
        const zoomCompensation = Math.max(arrowDragState.panel?.scale || 1, 1);
        const minWidthScale = 0.05 / zoomCompensation;
        const minHeightScale = 0.03 / zoomCompensation;
        const minHeadLengthScale = 0.03 / zoomCompensation;

        if (arrowDragState.mode === 'width') {
          const deltaWidth = ((local.x - arrowDragState.startLocalX) * 2) / base;
          annotation.widthScale = +clamp(arrowDragState.originWidthScale + deltaWidth, minWidthScale, 1.2).toFixed(3);
        } else if (arrowDragState.mode === 'shape' && annotation.type === 'arrow') {
          const tipX = (base * arrowDragState.originWidthScale) / 2;
          const originHeadLength = Math.max(8, base * (arrowDragState.originHeadLengthScale || minHeadLengthScale));
          const nextHeadLength = originHeadLength - (local.x - arrowDragState.startLocalX);
          const headLength = Math.max(8, Math.min(tipX, nextHeadLength));
          const maxHeadLength = Math.max(10, (base * annotation.widthScale) - 12);
          annotation.headLengthScale = +clamp(headLength / base, minHeadLengthScale, maxHeadLength / base).toFixed(3);
        } else if (arrowDragState.mode === 'height') {
          const deltaHeight = ((local.y - arrowDragState.startLocalY) * 2) / base;
          annotation.heightScale = +clamp(arrowDragState.originHeightScale + deltaHeight, minHeightScale, 0.8).toFixed(3);
        } else if (arrowDragState.mode === 'scale') {
          const widthRatio = Math.max(0.0001, arrowDragState.originWidthScale);
          const heightRatio = Math.max(0.0001, arrowDragState.originHeightScale);
          const nextWidth = clamp((Math.abs(local.x) * 2) / base, minWidthScale, 1.2);
          const nextHeight = clamp((Math.abs(local.y) * 2) / base, minHeightScale, 0.8);
          const uniformScale = Math.max(nextWidth / widthRatio, nextHeight / heightRatio);
          annotation.widthScale = +clamp(widthRatio * uniformScale, minWidthScale, 1.2).toFixed(3);
          annotation.heightScale = +clamp(heightRatio * uniformScale, minHeightScale, 0.8).toFixed(3);
          if (annotation.type === 'arrow') {
            annotation.headLengthScale = +clamp(
              Math.max(minHeadLengthScale, arrowDragState.originHeadLengthScale * uniformScale),
              minHeadLengthScale,
              Math.max(minHeadLengthScale, annotation.widthScale - minHeadLengthScale)
            ).toFixed(3);
          }
        }

        window.Annotations.clampAnnotationPosition(annotation, arrowDragState.width, arrowDragState.height, arrowDragState.panel);
        refreshArrowOverlay();
      });

      window.addEventListener('mouseup', stopDragging);
      window.addEventListener('mouseup', stopArrowDragging);
      window.addEventListener('mouseup', () => {
        config.scheduleHistoryCommit();
      });
      // resize fires continuously while the window is being resized. Rebuilding the figure on every event
      // stutters with nine large images, so throttle to once per animation frame.
      let resizeFrame = 0;
      window.addEventListener('resize', () => {
        if (resizeFrame) return;
        resizeFrame = window.requestAnimationFrame(() => {
          resizeFrame = 0;
          if (config.hasPanels()) config.buildFigure();
        });
      });
      window.addEventListener('dragover', (event) => {
        if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
        event.preventDefault();
        config.setDropActive(true);
      });
      window.addEventListener('drop', (event) => {
        if (event.defaultPrevented || !window.PanelIO.hasImageFileData(event.dataTransfer)) return;
        event.preventDefault();
        config.setDropActive(false);
        const files = window.PanelIO.extractImageFilesFromDataTransfer(event.dataTransfer);
        if (!files.length) return;
        config.loadFiles(files);
      });
      window.addEventListener('dragleave', (event) => {
        if (event.relatedTarget) return;
        config.setDropActive(false);
      });
      window.addEventListener('paste', (event) => {
        if (config.isEditableTarget(event.target)) return;
        const files = window.PanelIO.extractImageFilesFromClipboard(event);
        if (!files.length) return;
        event.preventDefault();
        if (config.getSelectedIndex() >= 0) config.loadFilesIntoPanel(files, config.getSelectedIndex());
        else config.loadFiles(files);
      });
      window.addEventListener('popstate', config.applyPopState);
      window.addEventListener('keydown', (event) => {
        const isUndo = (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z';
        const isRedo = ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'z')
          || (event.ctrlKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === 'y');
        const isDuplicate = (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'd';
        const isDelete = event.key === 'Backspace' || event.key === 'Delete';
        const step = event.shiftKey ? 10 : 1;
        const nudgeMap = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };

        if (config.isEditableTarget(event.target)) return;

        if (isUndo || isRedo) {
          event.preventDefault();
          if (isUndo) config.undoHistory();
          else config.redoHistory();
          return;
        }

        if (isDuplicate) {
          if (!config.duplicateSelectedArrow()) return;
          event.preventDefault();
          return;
        }

        if (isDelete) {
          if (!config.removeSelectedItem()) return;
          event.preventDefault();
          return;
        }

        if (nudgeMap[event.key]) {
          const [deltaX, deltaY] = nudgeMap[event.key];
          if (!config.nudgeSelectedItem(deltaX, deltaY)) return;
          event.preventDefault();
        }
      });
    }

    return {
      bindArrowInteractions,
      bindGlobalEvents,
      bindPanelInteractions,
    };
  }

  return {
    create,
  };
})();
