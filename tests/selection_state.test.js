const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/selection_state.js');

const { create } = window.SelectionState;

function makeState(overrides = {}) {
  return { selected: -1, selectedArrowId: null, ...overrides };
}

// ---------------------------------------------------------------------------
// setSelectedPanel
// ---------------------------------------------------------------------------

test('setSelectedPanel stores a numeric index', () => {
  const state = makeState();
  const sel = create(state);
  sel.setSelectedPanel(2);
  assert.equal(state.selected, 2);
});

test('setSelectedPanel stores -1 when given a non-number', () => {
  const state = makeState({ selected: 1 });
  const sel = create(state);
  sel.setSelectedPanel('bad');
  assert.equal(state.selected, -1);
});

// ---------------------------------------------------------------------------
// clearSelectedArrow / clearAllSelection
// ---------------------------------------------------------------------------

test('clearSelectedArrow nullifies selectedArrowId only', () => {
  const state = makeState({ selected: 1, selectedArrowId: 'arrow-x' });
  const sel = create(state);
  sel.clearSelectedArrow();
  assert.equal(state.selectedArrowId, null);
  assert.equal(state.selected, 1);
});

test('clearAllSelection resets both selected and selectedArrowId', () => {
  const state = makeState({ selected: 2, selectedArrowId: 'arrow-x' });
  const sel = create(state);
  sel.clearAllSelection();
  assert.equal(state.selected, -1);
  assert.equal(state.selectedArrowId, null);
});

// ---------------------------------------------------------------------------
// getSelectedPanelIndex / getSelectedArrowId
// ---------------------------------------------------------------------------

test('getSelectedPanelIndex returns -1 when nothing is selected', () => {
  const sel = create(makeState());
  assert.equal(sel.getSelectedPanelIndex(), -1);
});

test('getSelectedPanelIndex returns the stored index', () => {
  const sel = create(makeState({ selected: 3 }));
  assert.equal(sel.getSelectedPanelIndex(), 3);
});

test('getSelectedArrowId returns null when no arrow is selected', () => {
  const sel = create(makeState());
  assert.equal(sel.getSelectedArrowId(), null);
});

test('getSelectedArrowId returns the stored arrow id', () => {
  const sel = create(makeState({ selectedArrowId: 'arrow-abc' }));
  assert.equal(sel.getSelectedArrowId(), 'arrow-abc');
});

// ---------------------------------------------------------------------------
// hasSelectedPanel
// ---------------------------------------------------------------------------

test('hasSelectedPanel returns false when selected is -1', () => {
  const sel = create(makeState({ selected: -1 }));
  assert.equal(sel.hasSelectedPanel(4), false);
});

test('hasSelectedPanel returns true when index is within count', () => {
  const sel = create(makeState({ selected: 3 }));
  assert.equal(sel.hasSelectedPanel(4), true);
});

test('hasSelectedPanel returns false when index equals count', () => {
  const sel = create(makeState({ selected: 4 }));
  assert.equal(sel.hasSelectedPanel(4), false);
});

// ---------------------------------------------------------------------------
// restore
// ---------------------------------------------------------------------------

test('restore sets selected and selectedArrowId directly when in range', () => {
  const state = makeState();
  const sel = create(state);
  sel.restore({ selected: 2, selectedArrowId: 'arrow-z', count: 4 });
  assert.equal(state.selected, 2);
  assert.equal(state.selectedArrowId, 'arrow-z');
});

test('restore clamps selected to count - 1 when out of range', () => {
  const state = makeState();
  const sel = create(state);
  sel.restore({ selected: 10, selectedArrowId: null, count: 3 });
  assert.equal(state.selected, 2);
});

test('restore clamps negative selected to -1', () => {
  const state = makeState();
  const sel = create(state);
  sel.restore({ selected: -5, selectedArrowId: null, count: 3 });
  assert.equal(state.selected, -1);
});

// ---------------------------------------------------------------------------
// sanitize
// ---------------------------------------------------------------------------

test('sanitize clamps selected that exceeds count', () => {
  const state = makeState({ selected: 5 });
  const sel = create(state);
  sel.sanitize({ count: 3, getPanelAt: () => null });
  assert.equal(state.selected, 2);
});

test('sanitize returns false and keeps selectedArrowId when nothing changed', () => {
  const state = makeState({ selected: 1, selectedArrowId: 'arrow-1' });
  const sel = create(state);
  const changed = sel.sanitize({
    count: 4,
    getPanelAt: () => ({ arrows: [{ id: 'arrow-1' }] }),
  });
  assert.equal(changed, false);
  assert.equal(state.selectedArrowId, 'arrow-1');
});

test('sanitize clears selectedArrowId when selected panel is out of range', () => {
  const state = makeState({ selected: 5, selectedArrowId: 'arrow-1' });
  const sel = create(state);
  const changed = sel.sanitize({ count: 3, getPanelAt: () => null });
  assert.equal(changed, true);
  assert.equal(state.selectedArrowId, null);
});

test('sanitize clears selectedArrowId when the arrow no longer exists in the panel', () => {
  const state = makeState({ selected: 0, selectedArrowId: 'arrow-gone' });
  const sel = create(state);
  const changed = sel.sanitize({
    count: 2,
    getPanelAt: () => ({ arrows: [{ id: 'arrow-other' }] }),
  });
  assert.equal(changed, true);
  assert.equal(state.selectedArrowId, null);
});

test('sanitize clears selectedArrowId when selected is -1', () => {
  const state = makeState({ selected: -1, selectedArrowId: 'arrow-1' });
  const sel = create(state);
  const changed = sel.sanitize({ count: 4, getPanelAt: () => null });
  assert.equal(changed, true);
  assert.equal(state.selectedArrowId, null);
});
