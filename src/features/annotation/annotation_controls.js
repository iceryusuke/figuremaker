// ============================================================================
// Annotation control helpers
// ============================================================================

window.AnnotationControls = (() => {
  function create(config) {
    const dashPreviewState = {
      active: false,
      originalValue: null,
    };

    function getDefaultDimensions(type) {
      return window.Annotations.getDefaultDimensions(type);
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function syncTypePicker(value) {
      if (!config.DOM.annotationTypePicker) return;
      config.DOM.annotationTypePicker.querySelectorAll('.choice-chip').forEach((button) => {
        const active = button.dataset.value === value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

    function syncColorPicker(value) {
      config.DOM.arrowColor.value = value;
      if (!config.DOM.arrowColorPicker) return;
      config.DOM.arrowColorPicker.querySelectorAll('.color-chip').forEach((button) => {
        const active = button.dataset.value === value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

    function syncOutlineShapePicker(value) {
      config.DOM.outlineShape.value = value;
      if (!config.DOM.outlineShapePicker) return;
      config.DOM.outlineShapePicker.querySelectorAll('.shape-chip').forEach((button) => {
        const active = button.dataset.value === value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

    function syncOutlineLineStylePicker(value) {
      config.DOM.outlineLineStyle.value = value;
      if (!config.DOM.outlineLineStylePicker) return;
      config.DOM.outlineLineStylePicker.querySelectorAll('.line-style-chip').forEach((button) => {
        const active = button.dataset.value === value;
        button.classList.toggle('active', active);
        button.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

    function createOutlineDashPreviewMarkup(patternValue, lineStyle = 'dashed') {
      const annotation = {
        type: 'outline',
        shape: 'rect',
        color: 'white',
        strokeWidthScale: 0.012,
        lineStyle,
        dashPattern: patternValue,
      };
      const dashArray = window.Annotations.getOutlineDashArray(annotation, 2.2);
      const dashAttr = dashArray ? ` stroke-dasharray="${dashArray}"` : '';
      return `<svg viewBox="0 0 70 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <line x1="3" y1="6" x2="67" y2="6" stroke="#18160f" stroke-width="2.2" stroke-linecap="round"${dashAttr}/>
      </svg>`;
    }

    function renderDashPatternControl() {
      const value = config.DOM.outlineDashPattern.value || 'classic';
      const labelKey = `annotations.dashPattern${value.charAt(0).toUpperCase()}${value.slice(1)}`;
      config.DOM.outlineDashPatternLabel.textContent = window.I18n.t(labelKey);
      config.DOM.outlineDashPatternPreview.innerHTML = createOutlineDashPreviewMarkup(
        value,
        config.DOM.outlineLineStyle.value === 'dashed' ? 'dashed' : 'solid'
      );

      config.DOM.outlineDashPatternMenu.querySelectorAll('.dash-option').forEach((option) => {
        const optionValue = option.dataset.value;
        option.classList.toggle('active', optionValue === value);
        option.innerHTML = `${window.I18n.t(`annotations.dashPattern${optionValue.charAt(0).toUpperCase()}${optionValue.slice(1)}`)}<span class="dash-option-preview"></span>`;
        const preview = option.querySelector('.dash-option-preview');
        if (preview) preview.innerHTML = createOutlineDashPreviewMarkup(optionValue, 'dashed');
      });
    }

    function closeDashPatternMenu() {
      config.DOM.outlineDashPicker.classList.remove('open');
      config.DOM.outlineDashPatternBtn.setAttribute('aria-expanded', 'false');
    }

    function restoreDashPatternPreview() {
      if (!dashPreviewState.active) return;
      const annotation = config.getSelectedArrow();
      if (annotation && window.Annotations.supportsLineStyle(annotation.type) && dashPreviewState.originalValue) {
        annotation.dashPattern = dashPreviewState.originalValue;
        config.buildFigure();
      }
      dashPreviewState.active = false;
      dashPreviewState.originalValue = null;
      renderDashPatternControl();
    }

    function previewDashPattern(value) {
      const annotation = config.getSelectedArrow();
      if (!annotation || !window.Annotations.supportsLineStyle(annotation.type) || annotation.lineStyle !== 'dashed') return;
      if (!dashPreviewState.active) {
        dashPreviewState.active = true;
        dashPreviewState.originalValue = annotation.dashPattern;
      }
      annotation.dashPattern = value;
      config.DOM.outlineDashPattern.value = value;
      renderDashPatternControl();
      config.buildFigure();
    }

    function applyDashPatternValue(value) {
      config.DOM.outlineDashPattern.value = value;
      renderDashPatternControl();
      const annotation = config.getSelectedArrow();
      if (!annotation || !window.Annotations.supportsLineStyle(annotation.type)) return;
      annotation.dashPattern = value;
      config.updateAnnotationPreset(annotation);
      config.buildFigure();
      config.commitHistory();
    }

    function syncFromAnnotation(annotation) {
      if (!annotation) return;
      window.Annotations.normalizeAnnotation(annotation);
      config.DOM.annotationType.value = annotation.type;
      syncTypePicker(annotation.type);
      syncOutlineShapePicker(annotation.shape);
      syncColorPicker(annotation.color);
      syncOutlineLineStylePicker(annotation.lineStyle);
      config.DOM.outlineDashPattern.value = annotation.dashPattern;
      renderDashPatternControl();
    }

    function createAnnotationFromControls(panel, rect = null) {
      const type = config.DOM.annotationType.value;
      const referenceAnnotation = type === 'arrowhead' || type === 'arrow'
        ? config.getReferenceAnnotation(panel, type)
        : null;
      const selectedAnnotation = config.getSelectedArrow();
      const creationScaleCompensation = !selectedAnnotation && !referenceAnnotation
        ? Math.max(panel?.scale || 1, 1)
        : 1;
      const styleSource = type === 'arrow'
        ? null
        : (selectedAnnotation || config.state.annotationPreset || null);
      const defaults = getDefaultDimensions(type);

      const widthScale = styleSource?.type === type && typeof styleSource.widthScale === 'number'
        ? styleSource.widthScale
        : defaults.widthScale;
      const heightScale = styleSource?.type === type && typeof styleSource.heightScale === 'number'
        ? styleSource.heightScale
        : defaults.heightScale;
      const strokeWidthScale = styleSource?.type === 'outline' && typeof styleSource.strokeWidthScale === 'number'
        ? styleSource.strokeWidthScale
        : 0.012;
      const initialAnchor = rect
        ? window.PanelTransform.getPanelAnchorAtPoint(panel, rect.displayWidth, rect.displayHeight, rect.displayWidth / 2, rect.displayHeight / 2)
        : { x: 0.5, y: 0.5 };

      return window.AnnotationState.createAnnotation({
        color: config.DOM.arrowColor.value,
        heightScale: heightScale / creationScaleCompensation,
        headLengthScale: type === 'arrow' ? 0.045 / creationScaleCompensation : undefined,
        inheritReferenceSize: type !== 'arrow',
        initialX: initialAnchor.x,
        initialY: initialAnchor.y,
        panelRotation: window.PanelTransform.getPanelRotation(panel),
        referenceArrowhead: referenceAnnotation,
        shape: config.DOM.outlineShape.value,
        strokeWidthScale: strokeWidthScale / creationScaleCompensation,
        lineStyle: config.DOM.outlineLineStyle.value,
        dashPattern: config.DOM.outlineDashPattern.value,
        type,
        widthScale: widthScale / creationScaleCompensation,
      });
    }

    function replaceSelectedAnnotationType(nextType) {
      const annotation = config.getSelectedArrow();
      const panel = config.getSelectedPanel();
      const rect = config.getSelectedCellRect ? config.getSelectedCellRect() : null;
      if (!annotation || !panel || !rect || annotation.type === nextType) return false;

      const defaults = getDefaultDimensions(nextType);

      annotation.type = nextType;
      annotation.color = config.DOM.arrowColor.value;
      annotation.widthScale = clamp(defaults.widthScale, 0.05, 1.2);
      annotation.heightScale = clamp(defaults.heightScale, 0.03, 0.8);
      annotation.headLengthScale = nextType === 'arrow' ? undefined : annotation.headLengthScale;
      annotation.strokeWidthScale = 0.012;
      annotation.lineStyle = config.DOM.outlineLineStyle.value || 'solid';
      annotation.dashPattern = config.DOM.outlineDashPattern.value || 'classic';
      if (nextType === 'outline') {
        annotation.shape = config.DOM.outlineShape.value || annotation.shape || 'ellipse';
      }

      window.Annotations.clampAnnotationPosition(annotation, rect.displayWidth, rect.displayHeight, panel);
      config.updateAnnotationPreset(annotation);
      syncFromAnnotation(annotation);
      config.buildFigure();
      config.commitHistory();
      return true;
    }

    function bindEvents() {
      config.DOM.annotationType.addEventListener('change', () => {
        syncTypePicker(config.DOM.annotationType.value);
        if (replaceSelectedAnnotationType(config.DOM.annotationType.value)) return;
        config.renderArrowControls();
      });

      config.DOM.annotationTypePicker?.querySelectorAll('.choice-chip').forEach((button) => {
        button.addEventListener('click', () => {
          const nextValue = button.dataset.value;
          if (!nextValue || config.DOM.annotationType.value === nextValue) return;
          config.DOM.annotationType.value = nextValue;
          config.DOM.annotationType.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      config.DOM.arrowColorPicker?.querySelectorAll('.color-chip').forEach((button) => {
        button.addEventListener('click', () => {
          const nextValue = button.dataset.value;
          if (!nextValue || config.DOM.arrowColor.value === nextValue) return;
          syncColorPicker(nextValue);
          config.DOM.arrowColor.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      config.DOM.outlineShapePicker?.querySelectorAll('.shape-chip').forEach((button) => {
        button.addEventListener('click', () => {
          const nextValue = button.dataset.value;
          if (!nextValue || config.DOM.outlineShape.value === nextValue) return;
          syncOutlineShapePicker(nextValue);
          config.DOM.outlineShape.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      config.DOM.outlineLineStylePicker?.querySelectorAll('.line-style-chip').forEach((button) => {
        button.addEventListener('click', () => {
          const nextValue = button.dataset.value;
          if (!nextValue || config.DOM.outlineLineStyle.value === nextValue) return;
          syncOutlineLineStylePicker(nextValue);
          config.DOM.outlineLineStyle.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      config.DOM.outlineShape.addEventListener('change', () => {
        syncOutlineShapePicker(config.DOM.outlineShape.value);
        const annotation = config.getSelectedArrow();
        if (!annotation || annotation.type !== 'outline') return;
        annotation.shape = config.DOM.outlineShape.value;
        config.updateAnnotationPreset(annotation);
        config.buildFigure();
        config.commitHistory();
      });

      config.DOM.outlineLineStyle.addEventListener('change', () => {
        syncOutlineLineStylePicker(config.DOM.outlineLineStyle.value);
        const annotation = config.getSelectedArrow();
        if (!annotation || !window.Annotations.supportsLineStyle(annotation.type)) {
          renderDashPatternControl();
          config.renderArrowControls();
          return;
        }
        annotation.lineStyle = config.DOM.outlineLineStyle.value;
        if (annotation.lineStyle !== 'dashed') restoreDashPatternPreview();
        renderDashPatternControl();
        config.updateAnnotationPreset(annotation);
        config.buildFigure();
        config.commitHistory();
      });

      config.DOM.outlineDashPatternBtn.addEventListener('click', () => {
        const isOpen = config.DOM.outlineDashPicker.classList.toggle('open');
        config.DOM.outlineDashPatternBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        if (!isOpen) restoreDashPatternPreview();
      });

      config.DOM.outlineDashPatternMenu.addEventListener('mouseleave', restoreDashPatternPreview);
      config.DOM.outlineDashPatternMenu.querySelectorAll('.dash-option').forEach((option) => {
        option.addEventListener('mouseenter', () => previewDashPattern(option.dataset.value));
        option.addEventListener('focus', () => previewDashPattern(option.dataset.value));
        option.addEventListener('click', () => {
          dashPreviewState.active = false;
          dashPreviewState.originalValue = null;
          applyDashPatternValue(option.dataset.value);
          closeDashPatternMenu();
        });
      });

      document.addEventListener('click', (event) => {
        if (config.DOM.outlineDashPicker.contains(event.target)) return;
        restoreDashPatternPreview();
        closeDashPatternMenu();
      });

      config.DOM.addArrowBtn.addEventListener('click', () => {
        const panel = config.getSelectedPanel();
        const rect = config.getSelectedCellRect ? config.getSelectedCellRect() : null;
        if (!panel) return;
        if (!Array.isArray(panel.arrows)) panel.arrows = [];
        const annotation = createAnnotationFromControls(panel, rect);
        if (rect) {
          window.Annotations.clampAnnotationPosition(annotation, rect.displayWidth, rect.displayHeight, panel);
        }

        panel.arrows.push(annotation);
        config.selectionState.setSelectedArrow(annotation.id);
        config.updateAnnotationPreset(annotation);
        syncFromAnnotation(annotation);

        config.buildFigure();
        config.renderArrowList();
        config.commitHistory();
      });

      config.DOM.arrowColor.addEventListener('change', () => {
        syncColorPicker(config.DOM.arrowColor.value);
        const annotation = config.getSelectedArrow();
        if (!annotation) return;
        annotation.color = config.DOM.arrowColor.value;
        config.updateAnnotationPreset(annotation);
        config.buildFigure();
        config.commitHistory();
      });

      renderDashPatternControl();
      syncTypePicker(config.DOM.annotationType.value);
      syncColorPicker(config.DOM.arrowColor.value);
      syncOutlineShapePicker(config.DOM.outlineShape.value);
      syncOutlineLineStylePicker(config.DOM.outlineLineStyle.value);
    }

    return {
      bindEvents,
      createAnnotationFromControls,
      getDefaultDimensions,
      renderDashPatternControl,
      syncColorPicker,
      syncOutlineShapePicker,
      syncOutlineLineStylePicker,
      syncFromAnnotation,
      syncTypePicker,
    };
  }

  return {
    create,
  };
})();
