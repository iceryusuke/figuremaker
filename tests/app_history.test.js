const test = require('node:test');
const assert = require('node:assert/strict');

// AppHistory is a thin layer giving HistoryManager the comparison for "what change counts as one step".
// Only the minimum of window.history and the Undo / Redo buttons is set up.
globalThis.window = {
  history: {
    replaceState: () => {},
    pushState: () => {},
    back: () => {},
    forward: () => {},
  },
  location: { href: 'http://localhost/' },
};
require('../src/core/history_manager.js');
require('../src/app/history.js');

function buildSnapshot(panels, extra = {}) {
  return {
    count: 2,
    layoutId: '2h',
    selected: 0,
    selectedArrowId: null,
    annotationPreset: null,
    panels,
    controls: { gapPx: '6' },
    ...extra,
  };
}

function buildPanel(overrides = {}) {
  return {
    name: 'a.png', w: 100, h: 80, src: 'data:image/png;base64,AAAA', importSeq: 1, importSlot: 0,
    colorMode: 'color', scale: 1, ox: 0, oy: 0, rotation: 0, arrows: [], ...overrides,
  };
}

function buildHistory(initial) {
  let snapshot = initial;
  const DOM = { undoBtn: { disabled: false }, redoBtn: { disabled: false } };
  const api = window.AppHistory.create({
    DOM,
    applySnapshot: (next) => { snapshot = next; },
    captureSnapshot: () => snapshot,
    invalidateGeneratedOutput: () => {},
  });
  return { api, setSnapshot: (next) => { snapshot = next; } };
}

// Image data URLs are left out of the comparison (with 9 large photos one step took 40ms).
test('the image data URL is left out of the change comparison, but kept in the entry', () => {
  const { api, setSnapshot } = buildHistory(buildSnapshot([buildPanel(), null]));
  api.commit();
  // Only src differs (same serial number) = same image. Not counted as a step
  setSnapshot(buildSnapshot([buildPanel({ src: 'data:image/png;base64,BBBB' }), null]));
  api.commit();
  assert.equal(api.manager.canUndo(), false, 'a differing src with the same importSeq is not a step');
  assert.equal(api.manager.getState().entries[0].snapshot.panels[0].src, 'data:image/png;base64,AAAA', 'the entry still holds the data URL');
});

test('replacing an image (new importSeq) still counts as an undo step', () => {
  const { api, setSnapshot } = buildHistory(buildSnapshot([buildPanel(), null]));
  api.commit();
  setSnapshot(buildSnapshot([buildPanel({ src: 'data:image/png;base64,BBBB', importSeq: 2 }), null]));
  api.commit();
  assert.equal(api.manager.canUndo(), true);
});

test('moving a panel or changing its transform still counts as an undo step', () => {
  const { api, setSnapshot } = buildHistory(buildSnapshot([buildPanel(), null]));
  api.commit();
  setSnapshot(buildSnapshot([null, buildPanel()]));
  api.commit();
  assert.equal(api.manager.canUndo(), true, 'a reorder is a step');
  setSnapshot(buildSnapshot([null, buildPanel({ scale: 1.5 })]));
  api.commit();
  assert.equal(api.manager.getState().entries.length, 3, 'a zoom change is a step');
});

test('selection changes alone are still not an undo step', () => {
  const { api, setSnapshot } = buildHistory(buildSnapshot([buildPanel(), null]));
  api.commit();
  setSnapshot(buildSnapshot([buildPanel(), null], { selected: 1, selectedArrowId: 'x' }));
  api.commit();
  assert.equal(api.manager.canUndo(), false);
});
