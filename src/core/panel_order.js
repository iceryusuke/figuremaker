// ============================================================================
// Panel order helpers
// ----------------------------------------------------------------------------
// Only responsible for how `state.panels` is rearranged when rows are reordered in the sidebar
// panel list. A pure function touching neither DOM nor state, so it can be unit tested.
//
// What gets reordered is the "sequence of visible slots" itself. An empty slot (null) also moves
// as one entry. `state.panels` always has MAX_PANEL_COUNT entries and is longer than the slot
// count, so the excess is left untouched.
//
// Returns `null` for a request that moves nothing, so callers do not push useless history.
// ============================================================================

window.PanelOrder = (() => {
  function isValidSlot(index, slotCount) {
    return Number.isInteger(index) && index >= 0 && index < slotCount;
  }

  function normalizeSources(sourceIndices, slotCount) {
    if (!Array.isArray(sourceIndices) || sourceIndices.length === 0) return null;
    const unique = Array.from(new Set(sourceIndices));
    if (unique.length !== sourceIndices.length) return null;
    if (!unique.every((index) => isValidSlot(index, slotCount))) return null;
    return unique.sort((a, b) => a - b);
  }

  // Builds the "old position -> new position" table from the reordered arrangement.
  // Used to make the selected panel and the marks follow the panels that moved.
  function buildIndexMap(orderedOldIndices) {
    const indexMap = new Array(orderedOldIndices.length);
    orderedOldIndices.forEach((oldIndex, newIndex) => {
      indexMap[oldIndex] = newIndex;
    });
    return indexMap;
  }

  function isUnchanged(indexMap) {
    return indexMap.every((newIndex, oldIndex) => newIndex === oldIndex);
  }

  // Insert: take the sources out once, then put them back at targetIndex.
  // targetIndex refers to "the gap before that row" (slotCount for the end).
  function insertOrder(sources, slotCount, targetIndex) {
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > slotCount) return null;

    const sourceSet = new Set(sources);
    const remaining = [];
    for (let i = 0; i < slotCount; i += 1) {
      if (!sourceSet.has(i)) remaining.push(i);
    }

    // The insert position shifts forward by the number taken out
    const removedBefore = sources.filter((index) => index < targetIndex).length;
    remaining.splice(targetIndex - removedBefore, 0, ...sources);
    return remaining;
  }

  // Swap: exchange only the contents of the two slots; other rows do not move.
  function swapOrder(sources, slotCount, targetIndex) {
    if (sources.length !== 1) return null;
    if (!isValidSlot(targetIndex, slotCount)) return null;

    const order = [];
    for (let i = 0; i < slotCount; i += 1) order.push(i);
    const source = sources[0];
    order[source] = targetIndex;
    order[targetIndex] = source;
    return order;
  }

  // Rearranges back to the positions at load time (importSlot).
  // For "I reordered but want the original arrangement back"; only the order is restored.
  // Zoom, position, tilt, display and annotations move along with their panel.
  //
  // The destination is the "placed position", not the "import order". `[image, empty, empty, image]`,
  // loaded into only slots 1 and 4, is the original arrangement, so restoring does not move it
  // (otherwise the button would be enabled in what is already the initial state).
  //
  // Panels with no destination (slot gone after reducing the count, two panels claiming one slot, old data
  // without a position) go into free slots in import order (importSeq). For a contested slot, the first loaded wins.
  // Panels without a serial number either are placed last in their current order (never moved ahead).
  function restoreImportOrder({ panels, slotCount }) {
    if (!Array.isArray(panels)) return null;
    if (!Number.isInteger(slotCount) || slotCount <= 0) return null;

    const filled = [];
    const empty = [];
    for (let i = 0; i < slotCount; i += 1) {
      if (panels[i]) filled.push(i);
      else empty.push(i);
    }
    if (filled.length === 0) return null;

    const seqOf = (index) => {
      const value = panels[index].importSeq;
      return Number.isFinite(value) ? value : Infinity;
    };
    // For equal or missing numbers, keep the current order (stable sort)
    const bySeq = filled.slice().sort((a, b) => (seqOf(a) - seqOf(b)) || (a - b));

    const placed = new Array(slotCount).fill(null);
    const leftovers = [];
    bySeq.forEach((index) => {
      const slot = panels[index].importSlot;
      if (isValidSlot(slot, slotCount) && placed[slot] === null) placed[slot] = index;
      else leftovers.push(index);
    });
    let cursor = 0;
    leftovers.forEach((index) => {
      while (placed[cursor] !== null) cursor += 1;
      placed[cursor] = index;
    });
    // The remaining slots are empty. Which empty goes where is meaningless; assign old indices for the table
    let emptyCursor = 0;
    const orderedOldIndices = placed.map((index) => (index === null ? empty[emptyCursor++] : index));
    const indexMap = buildIndexMap(orderedOldIndices);
    if (isUnchanged(indexMap)) return null;

    const next = orderedOldIndices.map((oldIndex) => panels[oldIndex] || null);
    return {
      panels: next.concat(panels.slice(slotCount)),
      indexMap,
    };
  }

  function reorder({ panels, slotCount, sourceIndices, targetIndex, mode }) {
    if (!Array.isArray(panels)) return null;
    if (!Number.isInteger(slotCount) || slotCount <= 0) return null;

    const sources = normalizeSources(sourceIndices, slotCount);
    if (!sources) return null;

    const orderedOldIndices = mode === 'swap'
      ? swapOrder(sources, slotCount, targetIndex)
      : insertOrder(sources, slotCount, targetIndex);
    if (!orderedOldIndices) return null;

    const indexMap = buildIndexMap(orderedOldIndices);
    if (isUnchanged(indexMap)) return null;

    const next = orderedOldIndices.map((oldIndex) => panels[oldIndex] || null);
    return {
      panels: next.concat(panels.slice(slotCount)),
      indexMap,
    };
  }

  // After reordering, maps an index that pointed to an old slot to its new position.
  // Unselected (-1) or out-of-range values are returned as they are.
  function remapIndex(indexMap, index) {
    if (!Array.isArray(indexMap)) return index;
    if (!Number.isInteger(index) || index < 0 || index >= indexMap.length) return index;
    return indexMap[index];
  }

  return {
    remapIndex,
    reorder,
    restoreImportOrder,
  };
})();
