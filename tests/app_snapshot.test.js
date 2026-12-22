const test = require('node:test');
const assert = require('node:assert/strict');

// Snapshots read DOM values, so pass a minimal DOM stand-in holding only the needed inputs.
globalThis.window = {};
globalThis.Image = class {};
require('../src/core/panel_transform.js');
require('../src/features/annotation/annotations.js');
require('../src/core/annotation_state.js');
require('../src/features/import/panel_io.js');
require('../src/app/snapshot.js');

const CONTROL_IDS = ['dpiSel', 'mmW', 'pxW', 'gapPx', 'bgColor', 'lblColor', 'lblSize', 'lblPos', 'lblSingle', 'lblFont',
  'annotationType', 'outlineShape', 'arrowColor', 'outlineLineStyle', 'outlineDashPattern'];

function buildDom() {
  const DOM = { showLabel: { checked: false }, gapPxInput: { value: '6' } };
  CONTROL_IDS.forEach((id) => { DOM[id] = { value: 'x' }; });
  return DOM;
}

function buildPanel(overrides = {}) {
  return {
    img: {}, name: 'a.png', w: 100, h: 80, src: 'data:a', importSeq: 1, colorMode: 'color',
    scale: 1, ox: 0, oy: 0, rotation: 0, arrows: [], ...overrides,
  };
}

function buildState(overrides = {}) {
  return {
    count: 1, layout: { id: '1' }, panels: [buildPanel()], selected: 0, selectedArrowId: null,
    annotationPreset: null, prevScale: 1, ...overrides,
  };
}

const noop = () => {};
const applyOptions = (DOM, state, snapshot) => ({
  DOM, state, snapshot,
  buildFigure: noop, buildLayoutButtons: noop, ensurePanelSlots: noop,
  getLayouts: () => [{ id: '1' }], invalidateGeneratedOutput: noop, renderCountButtons: noop,
  syncSingleLabelOptions: noop, updateLabelOptionsState: noop,
});

test('capture stores panel offsets in output pixels, independent of the preview scale', () => {
  const DOM = buildDom();
  const half = window.AppSnapshot.capture({ DOM, state: buildState({ prevScale: 0.5, panels: [buildPanel({ ox: 20, oy: -10 })] }) });
  const full = window.AppSnapshot.capture({ DOM, state: buildState({ prevScale: 1, panels: [buildPanel({ ox: 40, oy: -20 })] }) });
  assert.deepEqual([half.panels[0].ox, half.panels[0].oy], [40, -20]);
  assert.equal(JSON.stringify(half), JSON.stringify(full), 'the same figure at two zoom levels must serialize identically');
});

test('apply restores offsets at the preview scale in effect now, not the one at capture time', () => {
  const DOM = buildDom();
  const captured = window.AppSnapshot.capture({ DOM, state: buildState({ prevScale: 0.5, panels: [buildPanel({ ox: 20, oy: -10 })] }) });
  const state = buildState({ prevScale: 2, panels: [] });
  window.AppSnapshot.apply(applyOptions(DOM, state, captured));
  assert.equal(state.panels[0].ox, 80);
  assert.equal(state.panels[0].oy, -40);
});

test('capture and apply round-trip without drifting', () => {
  const DOM = buildDom();
  const state = buildState({ prevScale: 0.37, panels: [buildPanel({ ox: 12.3457, oy: -7.8912 })] });
  const first = window.AppSnapshot.capture({ DOM, state });
  window.AppSnapshot.apply(applyOptions(DOM, state, first));
  const second = window.AppSnapshot.capture({ DOM, state });
  assert.equal(JSON.stringify(second), JSON.stringify(first));
});

test('a per-panel label color survives capture and apply, and its absence leaves the snapshot unchanged', () => {
  const DOM = buildDom();
  const plain = window.AppSnapshot.capture({ DOM, state: buildState() });
  const unset = window.AppSnapshot.capture({ DOM, state: buildState({ panels: [buildPanel({ labelColor: undefined })] }) });
  assert.equal(JSON.stringify(unset), JSON.stringify(plain), 'a panel without its own color must serialize as before');

  const captured = window.AppSnapshot.capture({ DOM, state: buildState({ panels: [buildPanel({ labelColor: 'yellow' })] }) });
  assert.equal(captured.panels[0].labelColor, 'yellow');
  const state = buildState({ panels: [] });
  window.AppSnapshot.apply(applyOptions(DOM, state, captured));
  assert.equal(state.panels[0].labelColor, 'yellow');
  const restoredPlain = buildState({ panels: [] });
  window.AppSnapshot.apply(applyOptions(DOM, restoredPlain, plain));
  assert.equal(restoredPlain.panels[0].labelColor, undefined);
});
