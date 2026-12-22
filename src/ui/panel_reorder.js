// ============================================================================
// Panel reorder helpers
// ----------------------------------------------------------------------------
// Handles reordering by dragging rows of the sidebar panel list: the drop indicators, the drag tag
// that follows the cursor, the live preview arrangement and lifted card, and the afterglow on release.
// The reorder itself (rearranging state.panels) is left to the pure functions in src/core/panel_order.js;
// committing it goes through movePanels, supplied by the caller.
// Split out of the renderer; its only outside dependencies are what is passed in config.
// ============================================================================

window.PanelReorder = (() => {
  // config:
  //   DOM / PANEL_COLORS / state / selectionState     ... the same objects the renderer receives
  //   getMarkedPanelIndices / getPanelSlotCount / getSlotLabel / movePanels
  //   flushHistoryCommit                              ... commit pending history before the live preview
  //   buildFigure(selectionViews)                     ... redraws the preview (the renderer's)
  //   drawPanel(canvas, panel, width, height)         ... draws the contents of the lifted card
  function create(config) {
    const { buildFigure, drawPanel } = config;

    // ------------------------------------------------------------------
    // Drag rows of the sidebar panel list to reorder
    // ------------------------------------------------------------------
    // On preview panels, mousedown on the canvas is already used to drag the image,
    // so reordering is accepted on sidebar rows only. The hit area is the row rectangle,
    // which never competes with image dragging.
    //
    // The result depends on where you drop:
    //   top / bottom 25% of a row (= between rows) -> insert. Following rows shift by one
    //   middle 50% of a row                        -> swap. Other rows do not move
    // When moving several rows at once (marked rows), a swap has no defined meaning,
    // so it is always treated as an insert.
    const DRAG_START_THRESHOLD_PX = 5;
    const SWAP_ZONE_RATIO = 0.25;
    const DRAG_GHOST_OFFSET_PX = 14;
    // How long moved cells stay lit after release
    const MOVED_PULSE_MS = 1600;

    let panelDrag = null;
    let movedPulseTimer = null;

    // A pointerdown that turned into a drag is still followed by a click.
    // Letting it through would change the panel selection just from grabbing and moving.
    // Install a listener that discards one click, and always remove it at the end of the same task.
    // A flag would be left set if no click ever arrived before the next action,
    // and would then eat one unrelated click.
    function swallowNextClick() {
      const cleanup = () => window.removeEventListener('click', swallow, true);
      function swallow(event) {
        event.stopPropagation();
        event.preventDefault();
        cleanup();
      }
      window.addEventListener('click', swallow, true);
      setTimeout(cleanup, 0);
    }

    function getPanelRows() {
      return Array.from(config.DOM.plist.querySelectorAll('.pitem'));
    }

    function clearDropIndicators() {
      getPanelRows().forEach((row) => {
        row.classList.remove('drop-before', 'drop-after', 'drop-swap');
        clearMarkColor(row);
      });
    }

    // Decides where a drop would land from the pointer position.
    // Outside the list (above or below), it means insert at the start / end.
    function resolveDropTarget(clientY, sources) {
      const rows = getPanelRows();
      if (!rows.length) return null;

      const allowSwap = sources.length === 1;
      const firstRect = rows[0].getBoundingClientRect();
      const lastRect = rows[rows.length - 1].getBoundingClientRect();
      if (clientY < firstRect.top) return { mode: 'insert', targetIndex: 0 };
      if (clientY > lastRect.bottom) return { mode: 'insert', targetIndex: rows.length };

      for (let index = 0; index < rows.length; index += 1) {
        const rect = rows[index].getBoundingClientRect();
        if (clientY > rect.bottom) continue;

        const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
        if (allowSwap && ratio > SWAP_ZONE_RATIO && ratio < 1 - SWAP_ZONE_RATIO) {
          return { mode: 'swap', targetIndex: index };
        }
        return { mode: 'insert', targetIndex: ratio < 0.5 ? index : index + 1 };
      }

      return { mode: 'insert', targetIndex: rows.length };
    }

    // `effective` says whether the live preview actually changed. No indicator is shown when dropping
    // would change nothing (so that someone hesitating mid-drag does not think it will land there).
    function showDropIndicator(drop, effective) {
      clearDropIndicators();
      if (!drop || !effective) return;

      const rows = getPanelRows();
      // The indicator colour is the carried panel's number. When moving several at once there is no single
      // colour, so only then fall back to the default (the var() fallback in the CSS).
      const carriedColor = panelDrag?.sources.length === 1 ? panelMarkColor(panelDrag.sources[0]) : null;
      const paint = (row) => applyMarkColor(row, carriedColor);
      if (drop.mode === 'swap') {
        const row = rows[drop.targetIndex];
        row?.classList.add('drop-swap');
        paint(row);
        return;
      }
      if (drop.targetIndex < rows.length) {
        rows[drop.targetIndex].classList.add('drop-before');
        paint(rows[drop.targetIndex]);
      } else {
        rows[rows.length - 1]?.classList.add('drop-after');
        paint(rows[rows.length - 1]);
      }
    }

    // ------------------------------------------------------------------
    // Carry what is being held along with the cursor
    // ------------------------------------------------------------------
    // Drop indicators alone show where it will land, but not what is being carried. The grabbed panel's
    // thumbnail follows the cursor, and for a swap the other panel's thumbnail is shown beside it
    // (to show visually which two panels trade places).
    function buildDragGhost(sources) {
      const ghost = document.createElement('div');
      ghost.className = 'pdrag-ghost';

      const stack = document.createElement('div');
      stack.className = 'pdrag-stack';
      sources.slice(0, 3).forEach((index) => {
        stack.appendChild(createGhostThumb(index));
      });
      if (sources.length > 1) {
        const count = document.createElement('span');
        count.className = 'pdrag-count';
        count.textContent = String(sources.length);
        stack.appendChild(count);
      }
      ghost.appendChild(stack);

      // Only for a swap: show the other panel, joined with the swap arrows
      const pair = document.createElement('div');
      pair.className = 'pdrag-pair';
      ghost.appendChild(pair);

      document.body.appendChild(ghost);
      return ghost;
    }

    // All reorder indicators are painted in this colour.
    // It matches the number at the start of each list row (.pmark), so "which number am I moving" can be
    // followed by the same colour in three places: drag tag, list and preview. The list is not rebuilt
    // during a drag, so the index passed here is the pre-grab slot number = the number shown on screen.
    function panelMarkColor(index) {
      return config.PANEL_COLORS[index % config.PANEL_COLORS.length];
    }

    // One indicator colour is not enough. To vary the strength for the outline (crisp), the outer glow and
    // the row fill (very faint), pass three versions of the colour with hex alpha.
    // `color-mix()` is avoided because the colour would vanish in browsers that do not support it.
    function applyMarkColor(element, color) {
      if (!element || !color) return;
      element.style.setProperty('--drag-mark', color);
      element.style.setProperty('--drag-mark-soft', `${color}8c`);
      element.style.setProperty('--drag-mark-faint', `${color}22`);
    }

    function clearMarkColor(element) {
      element.style.removeProperty('--drag-mark');
      element.style.removeProperty('--drag-mark-soft');
      element.style.removeProperty('--drag-mark-faint');
    }

    // Number badge placed on preview cells. Same number and colour as the drag tag and list circle.
    // Shared by drag tag (createGhostThumb), card (createDragFloat), moving cells and afterglow
    function createNumberBadge(className, index) {
      const number = document.createElement('span');
      number.className = className;
      number.style.background = panelMarkColor(index);
      number.textContent = config.getSlotLabel(index);
      return number;
    }

    // Look up in the pre-grab order. During a drag `state.panels` is the preview arrangement,
    // so looking there would show the carried panel itself instead of its swap partner.
    function createGhostThumb(index) {
      const panels = panelDrag?.base?.panels || config.state.panels;
      const panel = panels[index];
      const thumb = document.createElement('span');
      thumb.className = 'pdrag-thumb';
      if (panel) thumb.style.backgroundImage = `url("${window.PanelIO.getPanelThumbnail(panel.src)}")`;
      else thumb.classList.add('empty');
      thumb.style.borderColor = panelMarkColor(index);
      // Colour alone is unreadable unless you remember the numbering, so show the number on the tag.
      thumb.appendChild(createNumberBadge('pdrag-num', index));
      return thumb;
    }

    // ------------------------------------------------------------------
    // Lift the grabbed panel above the preview and slide it
    // ------------------------------------------------------------------
    // Lighting up a frame alone did not feel like anything was "moving".
    // A single copy of the grabbed panel floats, and slides to the destination cell every time the
    // drop target changes. The cell underneath is faded, so the card looks lifted.
    //
    // The key point is not to put the card inside `figWrap`. `buildFigure` recreates every cell with
    // `figWrap.innerHTML = ''` each time, so a card inside it would vanish mid-slide.
    // It lives in `canvasArea`, which is not rebuilt, and is only positioned to match.
    //
    // The card carries labels and annotations as well as the image (syncDragFloatOverlays).
    // Because the cell underneath is faded, an image-only card would make annotations seem to disappear
    // while an annotated panel is being moved.
    //
    // No card is shown when moving several panels (several floating cards make the result unreadable);
    // then only the drag tag and frame indicators are used.
    function createDragFloat(index) {
      const cell = config.DOM.figWrap.querySelector(`.pov[data-panel-index="${index}"]`);
      if (!cell) return null;

      const float = document.createElement('div');
      float.className = 'pdrag-float';
      const color = panelMarkColor(index);
      float.style.borderColor = color;
      float.appendChild(document.createElement('canvas'));

      // Which number is lifted is shown with the same number and colour as the drag tag
      float.appendChild(createNumberBadge('pdrag-float-num', index));

      config.DOM.canvasArea.appendChild(float);
      return float;
    }

    // Places the card over the cell that the grabbed panel now occupies.
    // `left` / `top` / `width` / `height` have transitions, so from the second call on
    // this simply produces the sliding motion.
    function positionDragFloat(index) {
      const float = panelDrag?.float;
      if (!float) return;
      const cell = config.DOM.figWrap.querySelector(`.pov[data-panel-index="${index}"]`);
      const panel = config.state.panels[index];
      if (!cell || !panel) return;

      // Fade the cell underneath so the card looks lifted
      cell.classList.add('pov-lifted');

      const cellRect = cell.getBoundingClientRect();
      const areaRect = config.DOM.canvasArea.getBoundingClientRect();
      const width = Math.round(cellRect.width);
      const height = Math.round(cellRect.height);
      float.style.left = `${Math.round(cellRect.left - areaRect.left + config.DOM.canvasArea.scrollLeft)}px`;
      float.style.top = `${Math.round(cellRect.top - areaRect.top + config.DOM.canvasArea.scrollTop)}px`;
      float.style.width = `${width}px`;
      float.style.height = `${height}px`;

      // In layouts where cell sizes differ (e.g. 3L), redraw instead of stretching.
      // A stretched copy would double up with the correct crop of the cell underneath.
      const canvas = float.querySelector('canvas');
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        drawPanel(canvas, panel, width, height);
      }
      syncDragFloatOverlays(float, cell);
    }

    // Copies the cell's label (.pbadge) and annotation layer (.arrow-layer) onto the card.
    // Cells are rebuilt whenever the drop target changes, with annotation positions laid out for that
    // cell's size, so cloning them each time matches the card's contents.
    // `cloneNode` does not copy event listeners and the card itself is pointer-events: none,
    // so the copies are inert pictures. Only the selection mark (.active) is removed:
    // handles and the x button lit on the card would suggest they can be used there.
    function syncDragFloatOverlays(float, cell) {
      float.querySelectorAll('.pbadge, .arrow-layer').forEach((element) => element.remove());
      const number = float.querySelector('.pdrag-float-num');
      cell.querySelectorAll('.pbadge, .arrow-layer').forEach((source) => {
        const copy = source.cloneNode(true);
        copy.querySelectorAll('.parrow.active').forEach((arrowEl) => arrowEl.classList.remove('active'));
        float.insertBefore(copy, number);
      });
    }

    function removeDragFloat() {
      panelDrag?.float?.remove();
      document.querySelectorAll('.pov-lifted').forEach((cell) => cell.classList.remove('pov-lifted'));
    }

    // ------------------------------------------------------------------
    // After release, light up the two that traded places together for a moment
    // ------------------------------------------------------------------
    // If every indicator vanished on release, only the result would remain and you could not tell
    // what traded with what. Only the moved cells glow in their number colours for about 1.6 s, then fade.
    // A purely visual afterglow that is stored in neither history nor state.
    function pulseMovedCells(indices) {
      clearMovedPulse();
      indices.forEach((index) => {
        const cell = config.DOM.figWrap.querySelector(`.pov[data-panel-index="${index}"]`);
        if (!cell) return;
        cell.classList.add('pov-swapped');
        applyMarkColor(cell, panelMarkColor(index));
        cell.appendChild(createNumberBadge('pov-swapped-num', index));
      });
      if (!indices.length) return;
      movedPulseTimer = window.setTimeout(clearMovedPulse, MOVED_PULSE_MS);
    }

    function clearMovedPulse() {
      if (movedPulseTimer) {
        window.clearTimeout(movedPulseTimer);
        movedPulseTimer = null;
      }
      document.querySelectorAll('.pov-swapped').forEach((cell) => {
        cell.classList.remove('pov-swapped');
        clearMarkColor(cell);
        cell.querySelector('.pov-swapped-num')?.remove();
      });
    }

    // Computes which cells to light after release, from the pre-grab order.
    // For a swap, the two that moved; for an insert, the destinations of the moved panels.
    function getMovedCells(drop, sources, basePanels) {
      const result = window.PanelOrder.reorder({
        mode: drop.mode,
        panels: basePanels,
        slotCount: config.getPanelSlotCount(),
        sourceIndices: sources,
        targetIndex: drop.targetIndex,
      });
      if (!result) return [];
      const moved = sources.map((index) => window.PanelOrder.remapIndex(result.indexMap, index));
      if (drop.mode !== 'swap') return moved;
      // In a swap, the displaced partner has also moved, to the grabbed position
      return Array.from(new Set(moved.concat(sources)));
    }

    function moveDragGhost(clientX, clientY) {
      if (!panelDrag?.ghost) return;
      panelDrag.ghost.style.transform = `translate(${clientX + DRAG_GHOST_OFFSET_PX}px, ${clientY + DRAG_GHOST_OFFSET_PX}px)`;
    }

    // The swap partner is replaced whenever the drop target changes.
    function syncDragGhostPair(drop, effective) {
      const pair = panelDrag?.ghost?.querySelector('.pdrag-pair');
      if (!pair) return;
      pair.innerHTML = '';
      if (!effective || drop?.mode !== 'swap') return;
      const mark = document.createElement('span');
      mark.className = 'pdrag-swapmark';
      mark.textContent = '⇄';
      pair.appendChild(mark);
      pair.appendChild(createGhostThumb(drop.targetIndex));
    }

    // ------------------------------------------------------------------
    // Show the result in the preview before dropping
    // ------------------------------------------------------------------
    // Reordering changes how the figure looks, and sidebar indicators alone make the result hard to
    // imagine. Each time the drop target changes, state.panels is rearranged provisionally and only the
    // preview is redrawn, so the finished figure is visible before release.
    // Nothing is pushed to history (commitHistory is not called). On release the state is first restored
    // and then the real movePanels runs, so a single Undo reverts it.
    //
    // buildFigure readjusts panel.ox / oy when the cell size changes.
    // Restoring from the preview has to undo those rewrites exactly as well.
    function capturePanelGeometry() {
      return config.state.panels.map((panel) => (panel ? {
        panel,
        logicalHeight: panel._logicalHeight,
        logicalWidth: panel._logicalWidth,
        ox: panel.ox,
        oy: panel.oy,
      } : null));
    }

    function restorePanelGeometry(saved) {
      saved.forEach((entry) => {
        if (!entry) return;
        entry.panel.ox = entry.ox;
        entry.panel.oy = entry.oy;
        entry.panel._logicalWidth = entry.logicalWidth;
        entry.panel._logicalHeight = entry.logicalHeight;
      });
    }

    function restoreDragBase() {
      if (!panelDrag?.base) return;
      config.state.panels = panelDrag.base.panels.slice();
      config.selectionState.setSelectedPanel(panelDrag.base.selected);
      restorePanelGeometry(panelDrag.base.geometry);
    }

    // Mark the moving cells on the preview too. Two identical glows would not tell which panel is the one
    // you are carrying, so the role is distinguished by line style.
    //   carried   ... the grabbed panel. At the original position when grabbed, then at the destination (solid)
    //   displaced ... the swap partner being pushed out (dashed)
    //
    // Colour is decided by the number the content came from, not by role. When roles had colours it was
    // always blue and orange: moving panel 3 glowed orange (= panel 4's colour) and did not match the number.
    // Pass pairs of { index: cell to mark, from: slot the content was originally in }.
    //
    // The number is shown as well as the colour, because matching colour to number otherwise takes a
    // moment. When moving one panel the card (.pdrag-float-num) already carries the number and repeating
    // it on the cell underneath would double it, so the carried side gets a number only when several are
    // moved (no card). The displaced partner always gets one.
    function markDragCells(carried = [], displaced = []) {
      document.querySelectorAll('.pov-carried, .pov-displaced').forEach((element) => {
        element.classList.remove('pov-carried', 'pov-displaced');
        clearMarkColor(element);
        element.querySelectorAll('.pov-drag-num').forEach((number) => number.remove());
      });
      const mark = (cells, className, withNumber) => {
        cells.forEach(({ index, from }) => {
          const cell = config.DOM.figWrap.querySelector(`.pov[data-panel-index="${index}"]`);
          if (!cell) return;
          cell.classList.add(className);
          applyMarkColor(cell, panelMarkColor(from));
          if (withNumber) cell.appendChild(createNumberBadge('pov-drag-num', from));
        });
      };
      mark(carried, 'pov-carried', carried.length > 1);
      mark(displaced, 'pov-displaced', true);
    }

    function applyDragPreview(drop) {
      if (!panelDrag?.base) return null;

      restoreDragBase();
      const result = drop ? window.PanelOrder.reorder({
        mode: drop.mode,
        panels: config.state.panels,
        slotCount: config.getPanelSlotCount(),
        sourceIndices: panelDrag.sources,
        targetIndex: drop.targetIndex,
      }) : null;

      if (result) {
        config.state.panels = result.panels;
        config.selectionState.setSelectedPanel(
          window.PanelOrder.remapIndex(result.indexMap, panelDrag.base.selected)
        );
      }

      // Redraw the preview only. Rebuilding the list would destroy the row being held.
      buildFigure({ renderArrows: false, renderPanels: false });

      // Mark the grabbed panel at the drop target once decided, otherwise at its original position.
      // The indicator sticks to what you are holding, so you never lose track of what you are carrying.
      const carried = panelDrag.sources.map((from) => ({
        from,
        index: result ? window.PanelOrder.remapIndex(result.indexMap, from) : from,
      }));
      // Only in a swap does the displaced partner move round to the grabbed position.
      // It comes from the drop target slot, so paint it in that number's colour.
      const displaced = result && drop.mode === 'swap'
        ? [{ from: drop.targetIndex, index: panelDrag.sources[0] }]
        : [];
      markDragCells(carried, displaced);
      // The card slides over the cell that the grabbed panel now occupies
      if (carried.length === 1) positionDragFloat(carried[0].index);
      return result;
    }

    function finishPanelDrag(drop) {
      if (!panelDrag) return;

      const { sources, active, ghost, base } = panelDrag;
      window.removeEventListener('pointermove', onPanelDragMove);
      window.removeEventListener('pointerup', onPanelDragEnd);
      window.removeEventListener('pointercancel', onPanelDragCancel);
      window.removeEventListener('keydown', onPanelDragKey, true);

      if (!active) {
        panelDrag = null;
        return;
      }

      swallowNextClick();
      config.DOM.plist.classList.remove('plist-dragging');
      clearDropIndicators();
      getPanelRows().forEach((row) => row.classList.remove('pitem-dragging'));
      ghost?.remove();
      removeDragFloat();
      markDragCells();

      // The preview is still in the provisional arrangement, so restore the pre-grab state before the real
      // move. That keeps history to one step, so a single Undo works.
      // restoreDragBase reads panelDrag, so null it only after this.
      restoreDragBase();
      // Decide what to light up from the pre-grab order (read before movePanels replaces the order)
      const movedCells = drop ? getMovedCells(drop, sources, base.panels) : [];
      panelDrag = null;

      if (!drop || !config.movePanels({ mode: drop.mode, sourceIndices: sources, targetIndex: drop.targetIndex })) {
        // No drop target, or a drop that moves nothing: redraw the restored state
        buildFigure();
        return;
      }

      // Add the afterglow to the cells redrawn by movePanels
      pulseMovedCells(movedCells);
    }

    function onPanelDragMove(event) {
      if (!panelDrag) return;

      if (!panelDrag.active) {
        const moved = Math.hypot(event.clientX - panelDrag.startX, event.clientY - panelDrag.startY);
        if (moved < DRAG_START_THRESHOLD_PX) return;
        panelDrag.active = true;
        // If a deferred commit from the previous action (e.g. pressing and releasing a mark circle) is still
        // pending, it would fire mid-drag and record the provisional order as a step. Flush it first
        config.flushHistoryCommit();
        config.DOM.plist.classList.add('plist-dragging');
        panelDrag.sources.forEach((index) => {
          config.DOM.plist.querySelector(`.pitem[data-slot="${index}"]`)?.classList.add('pitem-dragging');
        });
        // The baseline for restoring the preview is the state at the moment of grabbing
        panelDrag.base = {
          geometry: capturePanelGeometry(),
          panels: config.state.panels.slice(),
          selected: config.state.selected,
        };
        panelDrag.ghost = buildDragGhost(panelDrag.sources);
        // A leftover afterglow from the previous swap would confuse what is moving, so clear it first.
        // Clearing it also removes the colour variables, so add indicators after that
        clearMovedPulse();
        // Before a drop target is decided, first show "you are holding this" on the preview
        markDragCells(panelDrag.sources.map((index) => ({ from: index, index })));
        // When moving a single panel, lift it on the preview.
        // An empty slot has nothing to lift, so only the drag tag and frame indicators are shown
        if (panelDrag.sources.length === 1 && config.state.panels[panelDrag.sources[0]]) {
          panelDrag.float = createDragFloat(panelDrag.sources[0]);
          positionDragFloat(panelDrag.sources[0]);
        }
      }

      event.preventDefault();
      moveDragGhost(event.clientX, event.clientY);

      const drop = resolveDropTarget(event.clientY, panelDrag.sources);
      // Rebuilding the preview is expensive, so only do it when the drop target changes
      const key = drop ? `${drop.mode}:${drop.targetIndex}` : 'none';
      if (key === panelDrag.dropKey) return;
      panelDrag.dropKey = key;
      panelDrag.drop = drop;

      const result = applyDragPreview(drop);
      showDropIndicator(drop, !!result);
      syncDragGhostPair(drop, !!result);
    }

    function onPanelDragEnd() {
      finishPanelDrag(panelDrag?.drop || null);
    }

    function onPanelDragCancel() {
      finishPanelDrag(null);
    }

    // The preview holds a provisional arrangement during a drag, so if Undo or similar replaced
    // state.panels wholesale meanwhile, the restore baseline would point at stale objects.
    // Escape cancels; any other key (except a lone modifier) also restores the arrangement first and is
    // then passed through. The drag consistently ends the moment a key is pressed.
    const DRAG_IGNORED_KEYS = new Set(['Alt', 'Control', 'Meta', 'Shift']);

    function onPanelDragKey(event) {
      if (DRAG_IGNORED_KEYS.has(event.key)) return;
      if (event.key === 'Escape') event.preventDefault();
      finishPanelDrag(null);
    }

    function beginPanelDrag(event, startIndex) {
      if (panelDrag) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;

      // Grabbing a marked row moves all marked rows; grabbing an unmarked row moves just that one.
      const marked = config.getMarkedPanelIndices();
      const sources = marked.includes(startIndex) ? marked : [startIndex];

      panelDrag = {
        active: false,
        base: null,
        drop: null,
        dropKey: null,
        float: null,
        ghost: null,
        sources,
        startX: event.clientX,
        startY: event.clientY,
      };
      window.addEventListener('pointermove', onPanelDragMove);
      window.addEventListener('pointerup', onPanelDragEnd);
      window.addEventListener('pointercancel', onPanelDragCancel);
      window.addEventListener('keydown', onPanelDragKey, true);
    }

    return {
      beginPanelDrag,
    };
  }

  return {
    create,
  };
})();
