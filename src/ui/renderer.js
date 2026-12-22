// ============================================================================
// Renderer helpers
// ============================================================================

window.Renderer = (() => {
  function t(key, params) {
    return window.I18n.t(key, params);
  }

  // A slider thumb depicts the current value itself (.pcslider-rot / .pcslider-zoom in styles.css).
  // Write it back to a CSS variable whenever the value changes. The range is read from the slider's own
  // min / max, so raising the zoom limit needs no change here.
  function syncRotationThumb(slider, rotation) {
    slider.style.setProperty('--pcthumb-angle', `${rotation}deg`);
  }

  // The size follows the logarithm of the zoom factor. Factors spread multiplicatively from 0.1x to 10x, so
  // a linear mapping would leave less than 1px of difference across the commonly used 50-300%.
  // With a log scale 100% sits exactly in the middle and both directions change equally.
  // 3-15px is the square circumscribing the triangle. The top end nearly touches the 17px circle and the
  // bottom end stops just short of looking like a dot. The whole available range inside the thumb is
  // used so that differences in zoom are visible at a glance.
  function syncZoomThumb(slider, scale) {
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    const span = Math.log(max / min);
    const ratio = span > 0 ? Math.max(0, Math.min(1, Math.log(scale / min) / span)) : 0;
    slider.style.setProperty('--pcthumb-mark', `${(3 + ratio * 12).toFixed(1)}px`);
  }

  function create(config) {
    function getImportNoticeText() {
      const notice = config.state.importNotice;
      if (!notice) return '';

      const parts = [];
      if (notice.failedImageCount > 0) {
        parts.push(t('fileLoad.failedImages', { count: notice.failedImageCount }));
      }
      if (notice.skippedCount > 0) {
        // The "add more panels" hint is obsolete as soon as there is room. It is evaluated at display time
        // so it disappears after changing the panel count, removing a panel, or Undo.
        const hasEmptySlot = config.getFilledPanelCount() < config.getPanelSlotCount();
        if (notice.skippedReason === 'singleTarget') {
          parts.push(t('fileLoad.skippedSingleTarget', { count: notice.skippedCount }));
        } else if (!hasEmptySlot) {
          parts.push(t('fileLoad.skippedNoSlot', { count: notice.skippedCount }));
        }
      }
      return parts.join(' / ');
    }

    function syncSelectionUi() {
      document.querySelectorAll('.pov').forEach((element, elementIndex) => {
        element.classList.toggle('sel', elementIndex === config.state.selected);
      });

      document.querySelectorAll('.parrow').forEach((element) => {
        const belongsToSelectedPanel = element.closest('.pov')?.classList.contains('sel');
        element.classList.toggle('active', !!belongsToSelectedPanel && element.dataset.arrowId === config.state.selectedArrowId);
      });
    }

    function refreshSelectionViews({ renderPanels = true, renderArrows = true } = {}) {
      if (renderPanels) renderPanelList();
      if (renderArrows) renderArrowList();
      syncSelectionUi();
    }

    function setToolbarInfo({ kicker = '', title = '', meta = '' }) {
      const hasHeadline = !!(kicker || title);
      config.DOM.stbTitleRow.style.display = hasHeadline ? '' : 'none';
      config.DOM.stbKicker.textContent = kicker || '';
      config.DOM.stbKicker.style.display = kicker ? '' : 'none';
      config.DOM.stbTitle.textContent = title || '';
      config.DOM.stbTitle.style.display = title ? '' : 'none';
      config.DOM.stbMeta.textContent = meta || '';
      config.DOM.stbMeta.style.display = meta ? '' : 'none';
    }

    // Show the effective DPI beside the dimensions in the list only for panels upscaled on export;
    // others show nothing. Zoom, cell size and output DPI all change it, so call on list redraw and zoom.
    function syncEffectiveDpiMarks() {
      const dpi = config.getOutputDpi();
      const cells = config.state.layout?.cells || [];
      config.DOM.plist.querySelectorAll('.pitem[data-slot]').forEach((item) => {
        const index = Number(item.dataset.slot);
        const panel = config.state.panels[index];
        const mark = item.querySelector('.pdpi');
        if (!panel || !mark || !cells[index]) return;
        const { width, height } = config.getCellRect(cells[index], 1);
        const effective = Math.round(window.PanelTransform.getEffectiveDpi(panel, width, height, dpi));
        const low = effective < dpi;
        item.classList.toggle('lowdpi', low);
        mark.textContent = low ? t('images.lowDpi', { dpi: effective }) : '';
        mark.title = low ? t('images.lowDpiHint', { dpi: effective, output: dpi }) : '';
      });
    }

    function updateSelectedPanelInfo(index, panel) {
      syncEffectiveDpiMarks();
      if (config.state.selected !== index) return;
      setToolbarInfo({
        kicker: t('toolbar.selectedPanelKicker', {
          label: config.getSlotLabel(index),
        }),
        title: t('toolbar.selectedPanelTitle'),
        meta: t('toolbar.selectedPanelMeta', {
          height: panel.h,
          name: panel.name,
          scale: `${Math.round(panel.scale * 100)}%`,
          width: panel.w,
        }),
      });
    }

    function renderCountButtons() {
      config.DOM.cntRow.innerHTML = '';

      for (let i = 1; i <= config.PANEL_COLORS.length; i += 1) {
        const button = document.createElement('button');
        button.className = `cnt-btn${i === config.state.count ? ' active' : ''}`;
        button.textContent = i;
        button.addEventListener('click', () => {
          config.state.count = i;
          config.ensurePanelSlots();
          if (config.updateLabelOptionsState) config.updateLabelOptionsState();
          if (config.state.selected >= i) config.selectionState.setSelectedPanel(config.getNextFilledPanelIndex(0));
          if (!config.getSelectedArrow()) config.selectionState.clearSelectedArrow();
          renderCountButtons();
          buildLayoutButtons();
          buildFigure();
          config.commitHistory();
        });
        config.DOM.cntRow.appendChild(button);
      }
    }

    function renderLayoutPreview(layout) {
      const previewWidth = 42;
      const previewHeight = 30;
      // For layouts with a fixed cell ratio, the overall ratio is the grid ratio times the cell ratio
      const figureAspectRatio = layout.figureAspectRatio || ((layout.cols / layout.rows) * (layout.cellAspectRatio || 1));
      const showLayoutName = config.state.count === 1;
      const fittedWidth = Math.min(previewWidth, previewHeight * figureAspectRatio);
      const fittedHeight = fittedWidth / figureAspectRatio;
      const offsetX = (previewWidth - fittedWidth) / 2;
      const offsetY = (previewHeight - fittedHeight) / 2;
      const cellWidth = fittedWidth / layout.cols;
      const cellHeight = fittedHeight / layout.rows;
      let rects = '';

      layout.cells.forEach(([c1, r1, c2, r2]) => {
        rects += `<rect x="${(offsetX + c1 * cellWidth + 1).toFixed(1)}" y="${(offsetY + r1 * cellHeight + 1).toFixed(1)}" width="${((c2 - c1) * cellWidth - 2).toFixed(1)}" height="${((r2 - r1) * cellHeight - 2).toFixed(1)}" rx="1" fill="currentColor"/>`;
      });

      return `<svg width="42" height="30" viewBox="0 0 42 30" style="color:var(--border2);">${rects}</svg>${showLayoutName ? `<div class="lay-name">${layout.name}</div>` : ''}`;
    }

    function buildLayoutButtons() {
      config.DOM.layGrid.innerHTML = '';
      const layouts = config.getLayouts(config.state.count);

      if (!config.state.layout || !layouts.find((layout) => layout.id === config.state.layout.id)) {
        config.state.layout = layouts[0];
      }

      layouts.forEach((layout) => {
        const button = document.createElement('div');
        button.className = `lay-btn${layout.id === config.state.layout.id ? ' active' : ''}`;
        button.innerHTML = renderLayoutPreview(layout);
        button.addEventListener('click', () => {
          config.state.layout = layout;
          buildLayoutButtons();
          buildFigure();
          config.commitHistory();
        });
        config.DOM.layGrid.appendChild(button);
      });
    }

    // Resets one panel's zoom, position, tilt and colour mode to the as-imported state.
    // Annotations are kept, still following the image (delete them with the annotation controls).
    function resetPanelToImportState(panel, panelIndex) {
      const cell = config.state.layout?.cells?.[panelIndex];
      if (!panel || !cell) return false;

      const rect = config.getCellRect(cell, config.state.prevScale);
      let changed = window.Annotations.resetPanelTransform(panel, rect.displayWidth, rect.displayHeight);

      if (panel.colorMode !== 'color') {
        panel.colorMode = 'color';
        changed = true;
      }

      return changed;
    }

    // Reordering by dragging list rows lives in src/ui/panel_reorder.js.
    // Only preview redrawing and card drawing are lent to it from here.
    const panelReorder = window.PanelReorder.create({
      DOM: config.DOM,
      PANEL_COLORS: config.PANEL_COLORS,
      buildFigure,
      drawPanel,
      flushHistoryCommit: config.flushHistoryCommit,
      getMarkedPanelIndices: config.getMarkedPanelIndices,
      getPanelSlotCount: config.getPanelSlotCount,
      getSlotLabel: config.getSlotLabel,
      movePanels: config.movePanels,
      selectionState: config.selectionState,
      state: config.state,
    });

    function beginPanelDrag(event, startIndex) {
      panelReorder.beginPanelDrag(event, startIndex);
    }

    function renderPanelList() {
      config.DOM.plist.innerHTML = '';
      const slots = config.getPanelSlotCount();

      for (let i = 0; i < slots; i += 1) {
        const panel = config.state.panels[i];
        const color = config.PANEL_COLORS[i % config.PANEL_COLORS.length];
        const item = document.createElement('div');
        const isMarked = !!panel && config.isPanelMarked(i);
        item.className = `pitem${panel ? '' : ' empty'}${i === config.state.selected ? ' active' : ''}${isMarked ? ' marked' : ''}`;
        item.dataset.slot = String(i);

        if (panel) {
          // Order: [numbered mark][thumbnail][name, mode, dimensions][reset / remove].
          // Putting reset and remove inside the info column, with the Gray / Color toggle, is too wide and
          // the remove button overflows the frame.
          // A column of actions only at the right edge keeps them in the same place on every row.
          // The number goes inside the circle at the start of the row. The circle is the reorder selection
          // mark, and both "point at that panel", so separate ones would be two marks with one meaning.
          // Merging them also freed the thumbnail corner, so the image can be larger.
          // Row grip: as a pseudo-element it clashed with the drop indicator (.drop-before::before) and the line
          // shrank to a dot, so it is a real element
          item.innerHTML = `<span class="pgrip" aria-hidden="true"></span><button type="button" class="pmark${isMarked ? ' on' : ''}" style="--slot:${color};--slot-soft:${color}2e;" aria-pressed="${isMarked}" title="${t('images.markPanel', { slot: config.getSlotLabel(i) })}" aria-label="${t('images.markPanel', { slot: config.getSlotLabel(i) })}">${config.getSlotLabel(i)}</button><img class="pthumb" src="${window.PanelIO.getPanelThumbnail(panel.src)}" draggable="false" alt=""><div class="pinfo"><div class="pname">${panel.name}</div><div class="pmode-row"><div class="pmode-toggle" role="radiogroup" aria-label="${t('images.modeLabel')}"><button type="button" class="pmode-opt${panel.colorMode === 'gray' ? ' active' : ''}" data-mode="gray" role="radio" aria-checked="${panel.colorMode === 'gray'}">${t('images.modeGray')}</button><button type="button" class="pmode-opt${panel.colorMode === 'color' ? ' active' : ''}" data-mode="color" role="radio" aria-checked="${panel.colorMode === 'color'}">${t('images.modeColor')}</button></div></div><div class="pdims">${panel.w}×${panel.h}<span class="pdpi"></span></div></div><div class="pactions"><button class="prst" title="${t('images.resetPanel')}" aria-label="${t('images.resetPanel')}">↺</button><button class="pdel" data-i="${i}" aria-label="${t('images.removePanel')}">✕</button></div>`;
          item.addEventListener('click', (event) => {
            if (event.target.classList.contains('pdel') || event.target.classList.contains('prst') || event.target.closest('.pmode-toggle') || event.target.closest('.pmark')) return;
            selectPanel(i);
          });
          item.querySelectorAll('.pmode-opt').forEach((btn) => {
            btn.addEventListener('click', (event) => {
              event.stopPropagation();
              const mode = btn.dataset.mode;
              if (panel.colorMode === mode) return;
              panel.colorMode = mode;
              item.querySelectorAll('.pmode-opt').forEach((other) => {
                const on = other.dataset.mode === mode;
                other.classList.toggle('active', on);
                other.setAttribute('aria-checked', on ? 'true' : 'false');
              });
              buildFigure();
              updateSelectedPanelInfo(i, panel);
              config.commitHistory();
            });
          });
          item.querySelector('.prst').addEventListener('click', (event) => {
            event.stopPropagation();
            if (!resetPanelToImportState(panel, i)) return;
            buildFigure();
            config.commitHistory();
          });
          item.querySelector('.pdel').addEventListener('click', (event) => {
            event.stopPropagation();
            config.removePanelAt(i);
          });
          item.querySelector('.pmark').addEventListener('click', (event) => {
            event.stopPropagation();
            config.togglePanelMark(i);
          });
          item.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.pmark, .pdel, .prst, .pmode-toggle')) return;
            beginPanelDrag(event, i);
          });
          // If the browser's native drag (image or text selection) starts, it swallows the following
          // pointermove events and reordering stops working. Block it here.
          item.addEventListener('dragstart', (event) => event.preventDefault());
        } else {
          // Empty slots use the same layout: a non-clickable circle with just the number, to align columns.
          // The circle shows the number, so it is left out of the text.
          // Empty rows can be dragged too (reordering acts on the order of slots, and an empty one is a slot;
          // otherwise the row could not be grabbed). The grip is shown the same as on filled rows
          item.innerHTML = `<span class="pgrip" aria-hidden="true"></span><span class="pmark pmark-static" style="--slot:${color};">${config.getSlotLabel(i)}</span><div class="pthumb-e">＋</div><div class="pinfo"><div class="pname" style="color:var(--dim);">${t('images.emptyPanel')}</div></div>`;
          // Go through the same entry point as empty preview cells. Opening the file input directly would keep
          // the "replace target" left over from a cancelled replace (double-click) dialog,
          // and the image chosen here would overwrite that panel.
          item.addEventListener('click', () => {
            if (config.state.selected === i) config.openFilePicker({ targetIndex: i });
            else selectPanel(i);
          });
          item.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.pmark')) return;
            beginPanelDrag(event, i);
          });
          item.addEventListener('dragstart', (event) => event.preventDefault());
        }

        config.DOM.plist.appendChild(item);
      }
      syncEffectiveDpiMarks();

      // Show the reorder hint only when there is somewhere to move to (two or more slots).
      if (config.DOM.plistHint) {
        config.DOM.plistHint.style.display = slots > 1 ? '' : 'none';
      }

      // "Restore original order" is also shown only when there is somewhere to move to (two or more slots).
      // When there is nothing to restore (already in import order), pressing it would do nothing, so disable it.
      // The check is left to the same function that does the reorder (so the condition is not duplicated).
      if (config.DOM.resetOrderBtn) {
        config.DOM.resetOrderBtn.style.display = slots > 1 ? '' : 'none';
        config.DOM.resetOrderBtn.disabled = !window.PanelOrder.restoreImportOrder({
          panels: config.state.panels,
          slotCount: slots,
        });
      }

      const panelCount = config.getFilledPanelCount();
      const notices = [];
      if (panelCount === 0) {
        config.DOM.pnotice.innerHTML = '';
      } else if (panelCount < config.state.count) {
        notices.push(`<div class="notice warn">${t('images.addMore', { count: config.state.count - panelCount })}</div>`);
      } else {
        notices.push(`<div class="notice ok">${t('images.ready', { count: panelCount })}</div>`);
      }

      const importNoticeText = getImportNoticeText();
      if (importNoticeText) {
        notices.push(`<div class="notice warn">${importNoticeText}</div>`);
      }

      config.DOM.pnotice.innerHTML = notices.join('');

      config.DOM.exportBtn.disabled = panelCount === 0;
      config.DOM.copyBtn.disabled = panelCount === 0;
    }

    function renderArrowList() {
      const panel = config.getSelectedPanel();

      if (!panel) {
        config.DOM.annotationComposer?.classList.add('composer-locked');
        config.DOM.addArrowBtn.textContent = t('annotations.addSelectPanel');
        config.DOM.addArrowBtn.disabled = true;
        renderArrowControls();
        return;
      }

      config.DOM.annotationComposer?.classList.remove('composer-locked');
      if (!Array.isArray(panel.arrows)) panel.arrows = [];
      config.DOM.addArrowBtn.textContent = t('annotations.add');
      config.DOM.addArrowBtn.disabled = false;

      if (config.state.selectedArrowId && !panel.arrows.find((arrow) => arrow.id === config.state.selectedArrowId)) {
        config.selectionState.clearSelectedArrow();
      }

      renderArrowControls();
    }

    function renderArrowControls() {
      const annotation = config.getSelectedArrow();
      const activeType = annotation?.type || config.DOM.annotationType.value;
      const isOutline = activeType === 'outline';
      const hasLineStyle = window.Annotations.supportsLineStyle(activeType);

      if (config.DOM.annotationHint) {
        config.DOM.annotationHint.style.display = annotation ? '' : 'none';
        if (annotation) {
          config.DOM.annotationHint.textContent = t('annotations.manipulationHint', {
            mod: window.RuntimeBridge.getShortcutModifier(),
          });
        }
      }
      config.DOM.annotationComposer?.classList.toggle('outline-flow', isOutline);
      config.DOM.annotationComposer?.classList.toggle('arrow-flow', activeType === 'arrow');
      config.DOM.outlineShape.disabled = !isOutline;
      config.DOM.outlineLineStyle.disabled = !hasLineStyle;
      config.DOM.outlineShapeField.style.display = isOutline ? '' : 'none';
      config.DOM.outlineLineStyleField.style.display = hasLineStyle ? '' : 'none';
      config.DOM.outlineDashPatternField.style.display = hasLineStyle && config.DOM.outlineLineStyle.value === 'dashed' ? '' : 'none';
      config.DOM.outlineDashPatternBtn.disabled = !hasLineStyle || config.DOM.outlineLineStyle.value !== 'dashed';

      if (!annotation) {
        if (hasLineStyle) {
          config.DOM.outlineLineStyle.value = config.DOM.outlineLineStyle.value || 'solid';
          config.DOM.outlineDashPattern.value = config.DOM.outlineDashPattern.value || 'classic';
        }
        if (config.syncAnnotationTypeUi) config.syncAnnotationTypeUi(config.DOM.annotationType.value);
        if (config.syncAnnotationColorUi) config.syncAnnotationColorUi(config.DOM.arrowColor.value);
        if (config.syncOutlineShapeUi) config.syncOutlineShapeUi(config.DOM.outlineShape.value);
        if (config.syncOutlineLineStyleUi) config.syncOutlineLineStyleUi(config.DOM.outlineLineStyle.value);
        if (config.renderOutlineDashPatternControl) config.renderOutlineDashPatternControl();
        return;
      }

      config.DOM.annotationType.value = annotation.type;
      // Update the type chips along with the hidden select. Without this, clicking an annotation of another
      // type leaves the chips on the previous type, and pressing that chip does nothing.
      if (config.syncAnnotationTypeUi) config.syncAnnotationTypeUi(annotation.type);
      config.DOM.outlineShape.value = annotation.shape;
      if (config.syncOutlineShapeUi) config.syncOutlineShapeUi(annotation.shape);
      config.DOM.arrowColor.value = annotation.color;
      if (config.syncAnnotationColorUi) config.syncAnnotationColorUi(annotation.color);
      if (config.syncOutlineLineStyleUi) config.syncOutlineLineStyleUi(annotation.lineStyle);
      config.DOM.outlineLineStyle.value = annotation.lineStyle;
      config.DOM.outlineDashPattern.value = annotation.dashPattern;
      config.DOM.outlineDashPatternField.style.display = hasLineStyle && annotation.lineStyle === 'dashed' ? '' : 'none';
      config.DOM.outlineDashPatternBtn.disabled = !hasLineStyle || annotation.lineStyle !== 'dashed';
      if (config.renderOutlineDashPatternControl) config.renderOutlineDashPatternControl();
    }

    function selectArrow(arrowId) {
      const panel = config.getSelectedPanel();
      if (!panel || !Array.isArray(panel.arrows)) return;
      const annotation = panel.arrows.find((arrow) => arrow.id === arrowId);
      if (!annotation) return;
      if (config.blurActiveEditor) config.blurActiveEditor();
      config.selectionState.setSelectedArrow(arrowId);
      if (config.rememberAnnotationStyle) config.rememberAnnotationStyle(annotation);
      refreshSelectionViews({ renderPanels: false });
    }

    function selectPanel(index) {
      if (config.blurActiveEditor) config.blurActiveEditor();
      config.selectionState.setSelectedPanel(index);
      config.selectionState.clearSelectedArrow();
      refreshSelectionViews();

      const panel = config.state.panels[index];
      if (panel) updateSelectedPanelInfo(index, panel);
    }

    function previewPanelSelection(index) {
      config.selectionState.setSelectedPanel(index);
      config.selectionState.clearSelectedArrow();
      syncSelectionUi();

      const panel = config.state.panels[index];
      if (panel) updateSelectedPanelInfo(index, panel);
    }

    function applyGrayscale(context, width, height) {
      const imageData = context.getImageData(0, 0, width, height);
      const { data } = imageData;

      for (let i = 0; i < data.length; i += 4) {
        const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }

      context.putImageData(imageData, 0, 0);
    }

    function drawPanel(canvas, panel, width, height) {
      const context = canvas.getContext('2d');
      const background = config.DOM.bgColor.value;
      window.PanelRendering.drawPanelImage({
        applyGrayscale,
        backgroundColor: background,
        context,
        height,
        panel,
        width,
      });
    }

    function renderEmptyPanel(canvas, index, width, height) {
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff08';
      context.fillRect(0, 0, width, height);
      context.strokeStyle = '#ffffff25';
      context.setLineDash([5, 5]);
      context.strokeRect(1, 1, width - 2, height - 2);

      const panelColor = config.PANEL_COLORS[index % config.PANEL_COLORS.length] || '#ffffff';
      const labelFontSize = Math.max(18, Math.round(Math.min(width, height) * 0.12));
      const labelPadding = Math.max(14, Math.round(Math.min(width, height) * 0.08));
      context.setLineDash([]);
      context.fillStyle = `${panelColor}80`;
      context.font = `700 ${labelFontSize}px 'Helvetica Neue','Arial',sans-serif`;
      context.textAlign = 'left';
      context.textBaseline = 'top';
      context.fillText(config.getSlotLabel(index), labelPadding, labelPadding);

      context.fillStyle = '#ffffff35';
      context.font = `${Math.round(width * 0.1)}px Helvetica`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('＋', width / 2, height / 2);
    }

    // Label colour choices, in the same order as the colour chips in the sidebar
    const LABEL_COLORS = ['black', 'white', 'yellow'];
    const LABEL_COLOR_NAMES = { black: 'annotations.colorBlack', white: 'annotations.colorWhite', yellow: 'annotations.colorYellow' };

    // Only one palette is open across the whole figure. Clicking outside closes it
    let openLabelPalette = null;

    function closeLabelPalette() {
      if (!openLabelPalette) return;
      const { palette, badge, onOutsideClick } = openLabelPalette;
      palette.remove();
      badge.classList.remove('palette-open');
      document.removeEventListener('click', onOutsideClick, true);
      openLabelPalette = null;
    }

    // Three circles (black, white, yellow) beside the label. Picking one recolours that panel only and closes.
    // Cycling the colour on each press hides what will happen, so the choices are shown instead.
    function openLabelPaletteFor(badge, panel, position, padding) {
      closeLabelPalette();
      const palette = document.createElement('div');
      palette.className = 'pbadge-palette';
      const current = panel.labelColor || config.DOM.lblColor.value;
      LABEL_COLORS.forEach((value) => {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = `pbadge-swatch${value === current ? ' active' : ''}`;
        swatch.dataset.value = value;
        swatch.style.background = config.getLabelColor(value);
        swatch.title = t(LABEL_COLOR_NAMES[value]);
        swatch.setAttribute('aria-label', t(LABEL_COLOR_NAMES[value]));
        swatch.addEventListener('click', (event) => {
          event.stopPropagation();
          panel.labelColor = value;
          badge.style.color = config.getLabelColor(value);
          closeLabelPalette();
          config.commitHistory();
        });
        palette.appendChild(swatch);
      });
      // Placed beside the pressed label: right of a left-aligned label, left of a right-aligned one. Centred vertically
      badge.parentElement.appendChild(palette);
      const beside = `${padding + badge.offsetWidth + 8}px`;
      if (position === 'tl' || position === 'bl') palette.style.left = beside;
      else palette.style.right = beside;
      const centered = `${Math.max(2, padding + Math.round((badge.offsetHeight - palette.offsetHeight) / 2))}px`;
      if (position === 'tl' || position === 'tr') palette.style.top = centered;
      else palette.style.bottom = centered;

      const onOutsideClick = (event) => {
        if (palette.contains(event.target) || event.target === badge) return;
        closeLabelPalette();
      };
      document.addEventListener('click', onOutsideClick, true);
      badge.classList.add('palette-open');
      openLabelPalette = { palette, badge, onOutsideClick };
    }

    // Label font size comes from the short side of the smallest cell in the figure, not each panel's own,
    // so every panel gets the same size (labels in large cells do not grow)
    function getLabelFontSize() {
      const sizeRatio = parseFloat(config.DOM.lblSize.value) || 0.08;
      return window.FigureLayout.getLabelFontSize(config.state.layout, config.state.prevScale, config.getFigureMetrics(), sizeRatio);
    }

    function createLabelBadge(index, panel) {
      const badge = document.createElement('div');
      const fontSize = getLabelFontSize();
      const position = config.DOM.lblPos.value;
      const { padding, alignRight, alignBottom } = window.FigureLayout.getLabelPlacement(position, fontSize);

      badge.className = 'pbadge';
      badge.style.fontSize = `${fontSize}px`;
      badge.style.fontFamily = config.getLabelFont();
      // Use the panel's own colour if set, otherwise the colour from the display settings
      badge.style.color = config.getLabelColor(panel.labelColor || config.DOM.lblColor.value);
      badge.textContent = config.getLabel(index);
      badge.title = t('display.badgeColorTitle');

      // Pressing a label opens a palette beside it for that panel's colour only.
      // It is the way to fix just the labels lost against the background in figures mixing scans and photos.
      // A "selected panel colour" row in the sidebar would look like a second copy of the global one,
      // so the label itself is what you touch. Panel selection is unchanged (a single colour-only action)
      badge.addEventListener('click', (event) => {
        event.stopPropagation();
        if (openLabelPalette && openLabelPalette.badge === badge) closeLabelPalette();
        else openLabelPaletteFor(badge, panel, position, padding);
      });

      if (alignRight) badge.style.right = `${padding}px`;
      else badge.style.left = `${padding}px`;

      if (alignBottom) badge.style.bottom = `${padding}px`;
      else badge.style.top = `${padding}px`;

      return badge;
    }

    function refreshPanelOverlay(overlay, panel, panelIndex, width, height) {
      const arrowLayer = overlay.querySelector('.arrow-layer');
      if (!arrowLayer || !Array.isArray(panel.arrows)) return;

      arrowLayer.querySelectorAll('.parrow').forEach((arrowEl) => {
        const arrowId = arrowEl.dataset.arrowId;
        if (!panel.arrows.some((arrow) => arrow.id === arrowId)) arrowEl.remove();
      });

      panel.arrows.forEach((arrow) => {
        let arrowEl = arrowLayer.querySelector(`[data-arrow-id="${arrow.id}"]`);
        if (!arrowEl) {
          arrowEl = createArrowElement(arrow, panel, panelIndex, width, height);
          arrowLayer.appendChild(arrowEl);
        }
        updateArrowElement(arrowEl, arrow, panel, width, height);
      });
    }

    // Common handling for the control bars overlaid on the selected panel.
    // Zoom (right, vertical) and tilt (bottom, horizontal) share one update path to keep the display in step.
    function refreshPanelView(canvas, overlay, panel, panelIndex, width, height) {
      drawPanel(canvas, panel, width, height);
      refreshPanelOverlay(overlay, panel, panelIndex, width, height);
      updateSelectedPanelInfo(panelIndex, panel);
    }

    // Redraws a panel that received synced values, without rebuilding its DOM.
    // Calling buildFigure mid-drag or mid-slider would recreate the held element and break the gesture.
    function refreshPanelAt(panelIndex) {
      const overlay = config.DOM.figWrap.querySelector(`.pov[data-panel-index="${panelIndex}"]`);
      const panel = config.state.panels[panelIndex];
      const cell = config.state.layout?.cells[panelIndex];
      if (!overlay || !panel || !cell) return;
      const canvas = overlay.querySelector('canvas');
      const rect = config.getCellRect(cell, config.state.prevScale);
      refreshPanelView(canvas, overlay, panel, panelIndex, rect.displayWidth, rect.displayHeight);
      const zoomSlider = overlay.querySelector('.pcslider-zoom');
      const zoomLabel = overlay.querySelector('.pclbl-zoom');
      const rotSlider = overlay.querySelector('.pcslider-rot');
      const rotLabel = overlay.querySelector('.pclbl-rot');
      const rotation = window.PanelTransform.getPanelRotation(panel);
      if (zoomSlider) {
        zoomSlider.value = panel.scale;
        syncZoomThumb(zoomSlider, panel.scale);
      }
      if (zoomLabel) zoomLabel.textContent = `${Math.round(panel.scale * 100)}%`;
      if (rotSlider) {
        rotSlider.value = rotation;
        syncRotationThumb(rotSlider, rotation);
      }
      if (rotLabel) rotLabel.textContent = formatPanelRotation(rotation);
    }

    function formatPanelRotation(rotation) {
      const rounded = +rotation.toFixed(1);
      return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}°`;
    }

    function bindSliderFocusRelease(slider) {
      const releaseSliderFocus = () => {
        slider.blur();
      };
      slider.addEventListener('pointerup', releaseSliderFocus);
      slider.addEventListener('pointercancel', releaseSliderFocus);
      slider.addEventListener('change', releaseSliderFocus);
    }

    function createZoomControls(canvas, overlay, panel, panelIndex, width, height) {
      const controls = document.createElement('div');
      controls.className = 'pctrl pctrl-zoom';
      controls.innerHTML = `<button class="pcbtn" data-a="in" title="${t('panel.zoomIn')}" aria-label="${t('panel.zoomIn')}">＋</button><span class="pcslider-zoom-box"><input class="pcslider pcslider-zoom" type="range" min="0.1" max="${config.MAX_PANEL_IMAGE_SCALE}" step="0.05" value="${panel.scale}" aria-label="${t('panel.zoomAria')}"></span><button class="pcbtn" data-a="out" title="${t('panel.zoomOut')}" aria-label="${t('panel.zoomOut')}">−</button><span class="pclbl pclbl-zoom">${Math.round(panel.scale * 100)}%</span><button class="pcbtn" data-a="rst" title="${t('panel.zoomReset')}" aria-label="${t('panel.zoomReset')}">↺</button>`;

      const slider = controls.querySelector('.pcslider-zoom');
      const label = controls.querySelector('.pclbl-zoom');
      syncZoomThumb(slider, panel.scale);
      // The zoom slider is a horizontal range rotated 90 degrees by CSS to appear vertical (.pcslider-zoom).
      // Set its pre-rotation width to the height of the box that holds the vertical space. The box height
      // comes from CSS (48% of panel height) and the bar is not in the DOM yet, so copy it once it has a size.
      const sliderBox = controls.querySelector('.pcslider-zoom-box');
      new ResizeObserver(() => {
        slider.style.width = `${sliderBox.clientHeight}px`;
      }).observe(sliderBox);
      const syncWithImage = (mutatePanel) => {
        window.Annotations.applyPanelTransform(panel, width, height, mutatePanel);
      };
      const refresh = () => {
        slider.value = panel.scale;
        syncZoomThumb(slider, panel.scale);
        label.textContent = `${Math.round(panel.scale * 100)}%`;
        refreshPanelView(canvas, overlay, panel, panelIndex, width, height);
        config.propagatePanelTransform(panelIndex);
      };

      slider.addEventListener('input', () => {
        syncWithImage(() => {
          window.PanelTransform.setPanelScaleFromCenter(panel, parseFloat(slider.value));
        });
        syncZoomThumb(slider, panel.scale);
        label.textContent = `${Math.round(panel.scale * 100)}%`;
        refreshPanelView(canvas, overlay, panel, panelIndex, width, height);
        config.propagatePanelTransform(panelIndex);
        config.scheduleHistoryCommit();
      });
      bindSliderFocusRelease(slider);

      controls.querySelector('[data-a="in"]').addEventListener('click', () => {
        syncWithImage(() => {
          const nextScale = Math.min(config.MAX_PANEL_IMAGE_SCALE, +(panel.scale + 0.1).toFixed(2));
          window.PanelTransform.setPanelScaleFromCenter(panel, nextScale);
        });
        refresh();
        config.commitHistory();
      });

      controls.querySelector('[data-a="out"]').addEventListener('click', () => {
        syncWithImage(() => {
          const nextScale = Math.max(0.1, +(panel.scale - 0.1).toFixed(2));
          window.PanelTransform.setPanelScaleFromCenter(panel, nextScale);
        });
        refresh();
        config.commitHistory();
      });

      controls.querySelector('[data-a="rst"]').addEventListener('click', () => {
        syncWithImage(() => {
          panel.scale = 1;
          panel.ox = 0;
          panel.oy = 0;
        });
        refresh();
        config.commitHistory();
      });

      return controls;
    }

    // Bar for correcting a slightly tilted imported image on the spot, without editing the source file.
    function createRotationControls(canvas, overlay, panel, panelIndex, width, height) {
      const controls = document.createElement('div');
      controls.className = 'pctrl pctrl-rot';
      const initialRotation = window.PanelTransform.getPanelRotation(panel);
      controls.innerHTML = `<button class="pcbtn" data-a="ccw" title="${t('panel.rotateCcw')}" aria-label="${t('panel.rotateCcw')}">−</button><input class="pcslider pcslider-rot" type="range" min="${config.MIN_PANEL_ROTATION}" max="${config.MAX_PANEL_ROTATION}" step="${config.PANEL_ROTATION_STEP}" value="${initialRotation}" aria-label="${t('panel.rotateAria')}"><button class="pcbtn" data-a="cw" title="${t('panel.rotateCw')}" aria-label="${t('panel.rotateCw')}">＋</button><button class="pcbtn pcbtn-zero" data-a="rst" title="${t('panel.rotateReset')}" aria-label="${t('panel.rotateReset')}">0°</button><span class="pclbl pclbl-rot">${formatPanelRotation(initialRotation)}</span>`;

      const slider = controls.querySelector('.pcslider-rot');
      const label = controls.querySelector('.pclbl-rot');
      syncRotationThumb(slider, initialRotation);
      const applyRotation = (nextRotation) => {
        window.Annotations.applyPanelTransform(panel, width, height, () => {
          window.PanelTransform.setPanelRotation(panel, nextRotation);
        });
      };
      const refresh = () => {
        const rotation = window.PanelTransform.getPanelRotation(panel);
        slider.value = rotation;
        syncRotationThumb(slider, rotation);
        label.textContent = formatPanelRotation(rotation);
        refreshPanelView(canvas, overlay, panel, panelIndex, width, height);
        config.propagatePanelTransform(panelIndex);
      };
      const stepRotation = (delta) => {
        applyRotation(window.PanelTransform.getPanelRotation(panel) + delta);
        refresh();
        config.commitHistory();
      };

      slider.addEventListener('input', () => {
        applyRotation(parseFloat(slider.value));
        syncRotationThumb(slider, window.PanelTransform.getPanelRotation(panel));
        label.textContent = formatPanelRotation(window.PanelTransform.getPanelRotation(panel));
        refreshPanelView(canvas, overlay, panel, panelIndex, width, height);
        config.propagatePanelTransform(panelIndex);
        config.scheduleHistoryCommit();
      });
      bindSliderFocusRelease(slider);

      controls.querySelector('[data-a="ccw"]').addEventListener('click', () => stepRotation(-config.PANEL_ROTATION_STEP));
      controls.querySelector('[data-a="cw"]').addEventListener('click', () => stepRotation(config.PANEL_ROTATION_STEP));
      controls.querySelector('[data-a="rst"]').addEventListener('click', () => {
        applyRotation(0);
        refresh();
        config.commitHistory();
      });

      return controls;
    }

    const arrowOverlay = window.ArrowOverlay.create({
      interactions: config.interactions,
      state: config.state,
      selectArrow,
      selectPanel,
    });

    function createArrowElement(arrow, panel, panelIndex, width, height) {
      return arrowOverlay.createArrowElement(arrow, panel, panelIndex, width, height);
    }

    function updateArrowElement(arrowEl, arrow, panel, width, height) {
      arrowOverlay.updateArrowElement(arrowEl, arrow, panel, width, height);
    }

    function renderPanelOverlay(cell, index) {
      const rect = config.getCellRect(cell, config.state.prevScale);
      const overlay = document.createElement('div');
      overlay.className = `pov${index === config.state.selected ? ' sel' : ''}`;
      overlay.dataset.panelIndex = String(index);
      overlay.style.cssText = `left:${rect.displayX}px;top:${rect.displayY}px;width:${rect.displayWidth}px;height:${rect.displayHeight}px;`;

      overlay.addEventListener('dragenter', (event) => {
        if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
        event.preventDefault();
        previewPanelSelection(index);
      });
      overlay.addEventListener('dragover', (event) => {
        if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
        event.preventDefault();
        previewPanelSelection(index);
      });
      overlay.addEventListener('drop', (event) => {
        if (!window.PanelIO.hasImageFileData(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        config.setDropActive(false);
        const files = window.PanelIO.extractImageFilesFromDataTransfer(event.dataTransfer);
        if (!files.length) return;
        config.loadFilesIntoPanel(files, index);
      });

      const canvas = document.createElement('canvas');
      canvas.width = rect.displayWidth;
      canvas.height = rect.displayHeight;
      overlay.appendChild(canvas);
      let wasSelectedOnLastCanvasClick = false;

      const panel = config.state.panels[index];
      if (panel) {
        if (!Array.isArray(panel.arrows)) panel.arrows = [];
        drawPanel(canvas, panel, rect.displayWidth, rect.displayHeight);
        config.interactions.bindPanelInteractions({
          canvas,
          height: rect.displayHeight,
          onSelectPanel: selectPanel,
          overlay,
          panel,
          panelIndex: index,
          width: rect.displayWidth,
        });

        const grid = document.createElement('div');
        grid.className = 'pgrid';
        grid.innerHTML = config.makeGridSVG(rect.displayWidth, rect.displayHeight);
        overlay.appendChild(grid);

        if (config.DOM.showLabel.checked) {
          overlay.appendChild(createLabelBadge(index, panel));
        }

        const arrowLayer = document.createElement('div');
        arrowLayer.className = 'arrow-layer';
        panel.arrows.forEach((arrow) => {
          window.Annotations.normalizeAnnotation(arrow);
          arrowLayer.appendChild(createArrowElement(arrow, panel, index, rect.displayWidth, rect.displayHeight));
        });
        overlay.appendChild(arrowLayer);

        overlay.appendChild(createZoomControls(canvas, overlay, panel, index, rect.displayWidth, rect.displayHeight));
        overlay.appendChild(createRotationControls(canvas, overlay, panel, index, rect.displayWidth, rect.displayHeight));
      } else {
        renderEmptyPanel(canvas, index, rect.displayWidth, rect.displayHeight);
        overlay.style.cursor = 'pointer';
        overlay.addEventListener('click', () => {
          if (config.state.selected === index) config.openFilePicker({ targetIndex: index });
          else selectPanel(index);
        });
      }

      if (panel) {
        overlay.addEventListener('click', (event) => {
          if (event.target !== canvas) return;
          if (event.detail === 1) {
            wasSelectedOnLastCanvasClick = config.state.selected === index;
            return;
          }
          if (event.detail < 2) return;
          if (!wasSelectedOnLastCanvasClick || config.state.selected !== index) return;
          config.openFilePicker({ replace: true, targetIndex: index });
        });
      }

      overlay.addEventListener('click', () => selectPanel(index));
      return overlay;
    }

    // `selectionViews` narrows which views receive the final selection state. By default
    // the list, annotations and preview are all redrawn. Only during a reorder drag is it narrowed to the
    // preview (rebuilding the list would remove the held row and the drop indicators).
    function buildFigure(selectionViews) {
      if (!config.state.layout) return;

      const { layout, totalWidth, totalHeight, backgroundColor } = config.getFigureMetrics();
      const availableWidth = Math.max(80, config.DOM.canvasArea.clientWidth - 40);
      const availableHeight = Math.max(80, config.DOM.canvasArea.clientHeight - 40);
      const fitScale = Math.max(0.05, Math.min(1, availableWidth / totalWidth, availableHeight / totalHeight));
      const { min, max } = config.getStageViewScaleBounds(fitScale);
      const viewScale = Math.max(min, Math.min(max, config.state.viewScale || 1));
      const nextPrevScale = fitScale * viewScale;
      const previousPrevScale = config.state.prevScale || 1;
      const scaleRatio = previousPrevScale > 0 ? nextPrevScale / previousPrevScale : 1;

      if (Math.abs(scaleRatio - 1) > 0.0001) {
        config.state.panels.forEach((panel) => {
          if (!panel) return;
          // Recompute positions for the change in display scale. Do not round here.
          // History compares positions in output pixels (divided by the scale), so rounding would make
          // mere zooming or window resizing count as a change and push spurious history entries.
          panel.ox *= scaleRatio;
          panel.oy *= scaleRatio;
        });
      }

      config.state.prevScale = nextPrevScale;
      config.DOM.stageZoom.min = String(Math.round(min * 100));
      config.DOM.stageZoom.max = String(Math.round(max * 100));
      config.DOM.stageZoom.value = String(Math.round(viewScale * 100));
      config.DOM.stageZoomVal.textContent = `${Math.round(viewScale * 100)}%`;

      layout.cells.forEach((cell, index) => {
        const panel = config.state.panels[index];
        if (!panel) return;
        const logicalRect = config.getCellRect(cell, 1);
        const previousWidth = panel._logicalWidth ?? logicalRect.width;
        const previousHeight = panel._logicalHeight ?? logicalRect.height;

        if (Math.abs(previousWidth - logicalRect.width) > 0.0001 || Math.abs(previousHeight - logicalRect.height) > 0.0001) {
          window.PanelTransform.syncPanelToRectChange(
            panel,
            previousWidth,
            previousHeight,
            logicalRect.width,
            logicalRect.height
          );
        }

        panel._logicalWidth = logicalRect.width;
        panel._logicalHeight = logicalRect.height;
      });

      const displayWidth = Math.round(totalWidth * config.state.prevScale);
      const displayHeight = Math.round(totalHeight * config.state.prevScale);

      config.DOM.figWrap.style.width = `${displayWidth}px`;
      config.DOM.figWrap.style.height = `${displayHeight}px`;
      config.DOM.figWrap.style.background = backgroundColor;
      config.DOM.figWrap.innerHTML = '';
      config.DOM.emptySt.style.display = config.getFilledPanelCount() > 0 ? 'none' : 'flex';
      config.DOM.figWrap.style.display = 'block';

      layout.cells.forEach((cell, index) => {
        config.DOM.figWrap.appendChild(renderPanelOverlay(cell, index));
      });

      setToolbarInfo({
        title: t('toolbar.previewTitle'),
        meta: t('toolbar.previewMeta', {
          height: totalHeight,
          scale: `${Math.round(config.state.prevScale * 100)}%`,
          width: totalWidth,
        }),
      });
      refreshSelectionViews(selectionViews);
    }

    return {
      applyGrayscale,
      buildFigure,
      buildLayoutButtons,
      drawPanel,
      renderArrowControls,
      renderArrowList,
      renderCountButtons,
      renderPanelList,
      previewPanelSelection,
      refreshSelectionViews,
      refreshPanelAt,
      refreshPanelOverlay,
      selectArrow,
      selectPanel,
      setToolbarInfo,
      syncEffectiveDpiMarks,
      syncSelectionUi,
      updateArrowElement,
      updateSelectedPanelInfo,
    };
  }

  return {
    create,
    // The wheel also changes the zoom factor, so expose the same sync for it
    // (src/ui/interactions.js).
    syncZoomThumb,
  };
})();
