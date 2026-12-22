const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/panel_order.js');

const { reorder } = window.PanelOrder;

// Panel content is irrelevant to reorder decisions, so identifiable strings stand in.
// Empty slots stay null; we want to confirm they move as one slot along with the rest.
function slots(...values) {
  return values.map((value) => (value === null ? null : { name: value }));
}

function names(panels) {
  return panels.map((panel) => (panel ? panel.name : null));
}

// ---------------------------------------------------------------------------
// insert — slip one panel into another position
// ---------------------------------------------------------------------------

test('insert moves a panel down and shifts the ones it passes', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [0],
    targetIndex: 2,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', 'a', 'c', 'd']);
});

test('insert moves a panel up to the head', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [2],
    targetIndex: 0,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['c', 'a', 'b', 'd']);
});

test('insert moves a panel to the tail', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [0],
    targetIndex: 4,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', 'c', 'd', 'a']);
});

test('insert reports the new index of every slot', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [0],
    targetIndex: 2,
    mode: 'insert',
  });
  assert.deepEqual(result.indexMap, [1, 0, 2, 3]);
});

test('insert treats an empty slot as a slot that moves like any other', () => {
  const result = reorder({
    panels: slots('a', null, 'c', 'd'),
    slotCount: 4,
    sourceIndices: [2],
    targetIndex: 0,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['c', 'a', null, 'd']);
});

test('insert can move a panel into an empty slot position', () => {
  const result = reorder({
    panels: slots('a', 'b', null, null),
    slotCount: 4,
    sourceIndices: [0],
    targetIndex: 3,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', null, 'a', null]);
});

// ---------------------------------------------------------------------------
// insert — move several panels together
// ---------------------------------------------------------------------------

test('insert moves several panels together and keeps their order', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [0, 2],
    targetIndex: 4,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', 'd', 'a', 'c']);
});

test('insert accepts source indices given out of order', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [2, 0],
    targetIndex: 4,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', 'd', 'a', 'c']);
});

test('insert moves a group up above the target row', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd', 'e'),
    slotCount: 5,
    sourceIndices: [3, 4],
    targetIndex: 1,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['a', 'd', 'e', 'b', 'c']);
});

// ---------------------------------------------------------------------------
// swap — exchange the contents of just two slots
// ---------------------------------------------------------------------------

test('swap exchanges two panels and leaves the rest alone', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [1],
    targetIndex: 3,
    mode: 'swap',
  });
  assert.deepEqual(names(result.panels), ['a', 'd', 'c', 'b']);
});

test('swap reports only the two exchanged indices as moved', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c', 'd'),
    slotCount: 4,
    sourceIndices: [1],
    targetIndex: 3,
    mode: 'swap',
  });
  assert.deepEqual(result.indexMap, [0, 3, 2, 1]);
});

test('swap works when the target slot is empty', () => {
  const result = reorder({
    panels: slots('a', 'b', null, 'd'),
    slotCount: 4,
    sourceIndices: [0],
    targetIndex: 2,
    mode: 'swap',
  });
  assert.deepEqual(names(result.panels), [null, 'b', 'a', 'd']);
});

// ---------------------------------------------------------------------------
// A move that changes nothing returns null (to avoid piling up useless history)
// ---------------------------------------------------------------------------

test('reorder returns null when a panel is dropped on itself', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [1],
    targetIndex: 1,
    mode: 'swap',
  });
  assert.equal(result, null);
});

test('reorder returns null when insert lands on the gap just above the source', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [1],
    targetIndex: 1,
    mode: 'insert',
  });
  assert.equal(result, null);
});

test('reorder returns null when insert lands on the gap just below the source', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [1],
    targetIndex: 2,
    mode: 'insert',
  });
  assert.equal(result, null);
});

test('reorder returns null when there is no source', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [],
    targetIndex: 0,
    mode: 'insert',
  });
  assert.equal(result, null);
});

test('reorder returns null when a source index is outside the slot range', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [5],
    targetIndex: 0,
    mode: 'insert',
  });
  assert.equal(result, null);
});

test('reorder returns null when the insert target is outside the slot range', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [0],
    targetIndex: 4,
    mode: 'insert',
  });
  assert.equal(result, null);
});

test('reorder returns null when swap is asked for more than one source', () => {
  const result = reorder({
    panels: slots('a', 'b', 'c'),
    slotCount: 3,
    sourceIndices: [0, 1],
    targetIndex: 2,
    mode: 'swap',
  });
  assert.equal(result, null);
});

// ---------------------------------------------------------------------------
// Slots outside the range are untouched
// ---------------------------------------------------------------------------

test('reorder leaves entries beyond the slot count untouched', () => {
  // state.panels always has MAX_PANEL_COUNT entries, which is longer than
  // the number of displayed slots. Confirm the overflow is not pulled in.
  const result = reorder({
    panels: slots('a', 'b', 'keep1', 'keep2'),
    slotCount: 2,
    sourceIndices: [0],
    targetIndex: 2,
    mode: 'insert',
  });
  assert.deepEqual(names(result.panels), ['b', 'a', 'keep1', 'keep2']);
});

test('reorder does not mutate the panels array it was given', () => {
  const panels = slots('a', 'b', 'c');
  reorder({ panels, slotCount: 3, sourceIndices: [0], targetIndex: 3, mode: 'insert' });
  assert.deepEqual(names(panels), ['a', 'b', 'c']);
});

// ---------------------------------------------------------------------------
// remapIndex — used to keep selection and marks following
// ---------------------------------------------------------------------------

test('remapIndex follows a slot to its new position', () => {
  const { remapIndex } = window.PanelOrder;
  assert.equal(remapIndex([1, 0, 2, 3], 0), 1);
  assert.equal(remapIndex([1, 0, 2, 3], 3), 3);
});

test('remapIndex keeps -1 as -1', () => {
  const { remapIndex } = window.PanelOrder;
  assert.equal(remapIndex([1, 0, 2], -1), -1);
});

test('remapIndex keeps an index that the map does not cover', () => {
  const { remapIndex } = window.PanelOrder;
  assert.equal(remapIndex([1, 0], 5), 5);
});

// ---------------------------------------------------------------------------
// restoreImportOrder — put panels back where they were when loaded
// ---------------------------------------------------------------------------
// For "I reordered, now I want the original arrangement back".
// Each panel returns to its placed position (importSlot). Ones without a position
// go into free slots in load serial-number (importSeq) order.

const { restoreImportOrder } = window.PanelOrder;

// Build slots from [name, importSeq, importSlot?]. Omitting importSlot means "old data with no position"
function seqSlots(...entries) {
  return entries.map((entry) => {
    if (entry === null) return null;
    const [name, importSeq, importSlot] = entry;
    return importSlot === undefined ? { name, importSeq } : { name, importSeq, importSlot };
  });
}

test('restoreImportOrder returns null when panels sit in the slots they were loaded into, gaps included', () => {
  // Images placed only in 1 and 4 are the "original arrangement": the gaps must not be pushed to the end
  assert.equal(restoreImportOrder({
    panels: seqSlots(['a', 0, 0], null, null, ['d', 1, 3]),
    slotCount: 4,
  }), null);
});

test('restoreImportOrder moves a panel back to the slot it was loaded into', () => {
  // After moving d from slot 4 to 2. Restoring sends it back to 4, and the gap returns too
  const result = restoreImportOrder({
    panels: seqSlots(['a', 0, 0], ['d', 1, 3], null, null),
    slotCount: 4,
  });
  assert.deepEqual(names(result.panels), ['a', null, null, 'd']);
  assert.equal(window.PanelOrder.remapIndex(result.indexMap, 1), 3);
});

test('restoreImportOrder gives a contested slot to the panel loaded first and finds a free slot for the other', () => {
  // Put a in slot 2, move it to 1, put b into the freed slot 2. Both point to 2
  const result = restoreImportOrder({
    panels: seqSlots(['a', 0, 1], ['b', 1, 1], null),
    slotCount: 3,
  });
  assert.deepEqual(names(result.panels), ['b', 'a', null]);
});

test('restoreImportOrder falls back to load order when the loaded slot no longer exists', () => {
  // d was put in slot 4 with 4 panels; reduce to 2 displayed and then restore
  const result = restoreImportOrder({
    panels: seqSlots(['d', 1, 3], ['a', 0, 0]),
    slotCount: 2,
  });
  assert.deepEqual(names(result.panels), ['a', 'd']);
});

test('restoreImportOrder puts swapped panels back in the order they were loaded', () => {
  const result = restoreImportOrder({
    panels: seqSlots(['c', 2], ['b', 1], ['a', 0], ['d', 3]),
    slotCount: 4,
  });
  assert.deepEqual(names(result.panels), ['a', 'b', 'c', 'd']);
});

test('restoreImportOrder reports where each slot moved', () => {
  const result = restoreImportOrder({
    panels: seqSlots(['c', 2], ['b', 1], ['a', 0]),
    slotCount: 3,
  });
  // 0 (c) moves to 2, and 2 (a) moves to 0
  assert.equal(window.PanelOrder.remapIndex(result.indexMap, 0), 2);
  assert.equal(window.PanelOrder.remapIndex(result.indexMap, 1), 1);
  assert.equal(window.PanelOrder.remapIndex(result.indexMap, 2), 0);
});

test('restoreImportOrder returns null when the order is already the loaded one', () => {
  assert.equal(restoreImportOrder({
    panels: seqSlots(['a', 0], ['b', 1], ['c', 2]),
    slotCount: 3,
  }), null);
});

test('restoreImportOrder keeps empty slots after the panels when no loaded slot is known', () => {
  const result = restoreImportOrder({
    panels: seqSlots(null, ['b', 1], null, ['a', 0]),
    slotCount: 4,
  });
  assert.deepEqual(names(result.panels), ['a', 'b', null, null]);
});

test('restoreImportOrder leaves slots beyond the shown count untouched', () => {
  const result = restoreImportOrder({
    panels: seqSlots(['b', 1], ['a', 0], ['z', 9]),
    slotCount: 2,
  });
  assert.deepEqual(names(result.panels), ['a', 'b', 'z']);
});

test('restoreImportOrder keeps the current order for panels with no load number', () => {
  // Panels without a serial number keep their current order and go to the back (never pushed forward)
  const result = restoreImportOrder({
    panels: [{ name: 'x' }, { name: 'a', importSeq: 0 }, { name: 'y' }],
    slotCount: 3,
  });
  assert.deepEqual(names(result.panels), ['a', 'x', 'y']);
});

test('restoreImportOrder returns null for an empty list', () => {
  assert.equal(restoreImportOrder({ panels: [null, null], slotCount: 2 }), null);
});

test('restoreImportOrder rejects a broken slot count', () => {
  assert.equal(restoreImportOrder({ panels: seqSlots(['a', 0]), slotCount: 0 }), null);
});

test('restoreImportOrder follows the load number, not the file name', () => {
  // If name order matched load order, an implementation using the wrong key would slip through.
  // Here name order (apple -> zebra) and load order (zebra -> apple) are deliberately reversed
  const result = restoreImportOrder({
    panels: seqSlots(['apple', 1], ['zebra', 0]),
    slotCount: 2,
  });
  assert.deepEqual(names(result.panels), ['zebra', 'apple']);
});
