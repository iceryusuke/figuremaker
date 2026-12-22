// ============================================================================
// Arrow overlay helpers
// ----------------------------------------------------------------------------
// Creates and updates the DOM elements for the annotations (arrows / frames) overlaid on the preview.
// Split out of the renderer; its only outside dependencies are interactions / state and
// a thin boundary of panel and arrow selection callbacks.
// ============================================================================

window.ArrowOverlay = (() => {
  function t(key, params) {
    return window.I18n.t(key, params);
  }

  function createResizeCursor(angle) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <g transform="translate(16 16) rotate(${angle})">
        <line x1="-8" y1="0" x2="8" y2="0" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="-8" y1="0" x2="-4.5" y2="-3.5" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="-8" y1="0" x2="-4.5" y2="3.5" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="8" y1="0" x2="4.5" y2="-3.5" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="8" y1="0" x2="4.5" y2="3.5" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="-8" y1="0" x2="8" y2="0" stroke="rgba(24,22,15,0.85)" stroke-width="1.1" stroke-linecap="round"/>
        <line x1="-8" y1="0" x2="-4.5" y2="-3.5" stroke="rgba(24,22,15,0.85)" stroke-width="1.1" stroke-linecap="round"/>
        <line x1="-8" y1="0" x2="-4.5" y2="3.5" stroke="rgba(24,22,15,0.85)" stroke-width="1.1" stroke-linecap="round"/>
        <line x1="8" y1="0" x2="4.5" y2="-3.5" stroke="rgba(24,22,15,0.85)" stroke-width="1.1" stroke-linecap="round"/>
        <line x1="8" y1="0" x2="4.5" y2="3.5" stroke="rgba(24,22,15,0.85)" stroke-width="1.1" stroke-linecap="round"/>
      </g>
    </svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 16 16, pointer`;
  }

  function createRotateCursor(angle) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <g transform="translate(16 16) rotate(${angle})">
        <path d="M 0 -9 A 9 9 0 1 1 -8.2 3.8" fill="none" stroke="white" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M -8.2 3.8 L -10.8 -1.1 L -5.5 0.1 Z" fill="white"/>
        <path d="M 0 -9 A 9 9 0 1 1 -8.2 3.8" fill="none" stroke="rgba(24,22,15,0.85)" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M -8.2 3.8 L -10.8 -1.1 L -5.5 0.1 Z" fill="rgba(24,22,15,0.85)"/>
      </g>
    </svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 16 16, pointer`;
  }

  function create({ interactions, state, selectArrow, selectPanel }) {
    function updateArrowElement(arrowEl, arrow, panel, width, height) {
      const metrics = window.Annotations.getAnnotationMetrics(arrow, width, height, panel);
      const isArrow = arrow.type === 'arrow';
      const shapeHandleLeft = isArrow ? (metrics.totalWidth - metrics.headLength - 5) : null;
      const shapeHandleTop = isArrow ? 1 : null;
      arrowEl.style.left = `${metrics.left}px`;
      arrowEl.style.top = `${metrics.top}px`;
      arrowEl.style.width = `${metrics.bboxWidth}px`;
      arrowEl.style.height = `${metrics.bboxHeight}px`;
      arrowEl.className = `parrow${arrow.id === state.selectedArrowId ? ' active' : ''}${isArrow ? ' type-arrow' : ''}`;
      arrowEl.innerHTML = `<div class="arrow-frame${isArrow ? ' arrow-frame-shape' : ''}" style="width:${metrics.outerWidth}px;height:${metrics.outerHeight}px;transform:translate(-50%, -50%) rotate(${metrics.displayAngle}deg);">
        ${window.Annotations.buildAnnotationSvgMarkup(arrow, width, height, panel)}
        <button type="button" class="arrow-action delete" data-action="delete" title="${t('annotations.actionDelete')}" aria-label="${t('annotations.actionDelete')}">×</button>
        <button type="button" class="arrow-action duplicate" data-action="duplicate" title="${t('annotations.actionDuplicate')}" aria-label="${t('annotations.actionDuplicate')}">⧉</button>
        <div class="arrow-handle rotate" data-handle="rotate" title="${t('annotations.actionRotate')}"></div>
        <div class="arrow-handle width" data-handle="width" title="${t('annotations.actionResizeWidth')}"></div>
        <div class="arrow-handle height" data-handle="height" title="${t('annotations.actionResizeHeight')}"></div>
        <div class="arrow-handle scale" data-handle="scale" title="${t('annotations.actionScale')}"></div>
        ${isArrow
          ? `<div class="arrow-handle shape" data-handle="shape" title="${t('annotations.actionAdjustArrowHead')}" style="left:${shapeHandleLeft}px;top:${shapeHandleTop}px;"></div>`
          : ''}
      </div>`;

      const widthHandle = arrowEl.querySelector('[data-handle="width"]');
      const heightHandle = arrowEl.querySelector('[data-handle="height"]');
      const scaleHandle = arrowEl.querySelector('[data-handle="scale"]');
      const rotateHandle = arrowEl.querySelector('[data-handle="rotate"]');
      const shapeHandle = arrowEl.querySelector('[data-handle="shape"]');
      if (widthHandle) widthHandle.style.cursor = createResizeCursor(metrics.displayAngle);
      if (heightHandle) heightHandle.style.cursor = createResizeCursor(metrics.displayAngle + 90);
      if (scaleHandle) scaleHandle.style.cursor = createResizeCursor(metrics.displayAngle + 45);
      if (rotateHandle) rotateHandle.style.cursor = createRotateCursor(metrics.displayAngle);
      if (shapeHandle) shapeHandle.style.cursor = createResizeCursor(metrics.displayAngle);
    }

    function createArrowElement(arrow, panel, panelIndex, width, height) {
      const arrowEl = document.createElement('div');
      arrowEl.className = `parrow${arrow.id === state.selectedArrowId ? ' active' : ''}`;
      arrowEl.dataset.arrowId = arrow.id;
      arrowEl.title = t('annotations.actionMove');
      updateArrowElement(arrowEl, arrow, panel, width, height);

      interactions.bindArrowInteractions({
        arrow,
        arrowEl,
        height,
        onSelectArrow: selectArrow,
        onSelectPanel: selectPanel,
        panel,
        panelIndex,
        width,
      });

      return arrowEl;
    }

    return {
      createArrowElement,
      updateArrowElement,
    };
  }

  return {
    create,
  };
})();
