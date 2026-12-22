const test = require('node:test');
const assert = require('node:assert/strict');

// Minimal stub: normalizeAnnotation sets defaults only when fields are missing,
// matching the real behaviour closely enough for these unit tests.
globalThis.window = {
  Annotations: {
    normalizeAnnotation(annotation) {
      if (typeof annotation.type !== 'string') annotation.type = 'arrowhead';
      if (typeof annotation.shape !== 'string') annotation.shape = 'ellipse';
      if (typeof annotation.angle !== 'number') annotation.angle = 0;
      if (typeof annotation.scale !== 'number') annotation.scale = 1;
      if (typeof annotation.size !== 'number') annotation.size = 0.026;
      if (typeof annotation.widthScale !== 'number') annotation.widthScale = 0.1;
      if (typeof annotation.heightScale !== 'number') annotation.heightScale = 0.1;
      if (typeof annotation.strokeWidthScale !== 'number') annotation.strokeWidthScale = 0.012;
      if (typeof annotation.lineStyle !== 'string') annotation.lineStyle = 'solid';
      if (typeof annotation.dashPattern !== 'string') annotation.dashPattern = 'classic';
    },
  },
};

require('../src/core/annotation_state.js');

const {
  cloneAnnotationData,
  cloneAnnotationStyle,
  createAnnotation,
  getReferenceAnnotation,
  getSelectedArrow,
} = window.AnnotationState;

function makeAnnotation(overrides = {}) {
  return {
    id: 'arrow-1',
    x: 0.5,
    y: 0.5,
    type: 'arrowhead',
    shape: 'ellipse',
    angle: 45,
    scale: 1,
    color: '#ffffff',
    size: 0.026,
    widthScale: 0.1,
    heightScale: 0.1,
    headLengthScale: undefined,
    strokeWidthScale: 0.012,
    lineStyle: 'solid',
    dashPattern: 'classic',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// cloneAnnotationData
// ---------------------------------------------------------------------------

test('cloneAnnotationData copies all fields including id, x, y', () => {
  const annotation = makeAnnotation({ id: 'arrow-abc', x: 0.3, y: 0.7, angle: 90 });
  const clone = cloneAnnotationData(annotation);
  assert.equal(clone.id, 'arrow-abc');
  assert.equal(clone.x, 0.3);
  assert.equal(clone.y, 0.7);
  assert.equal(clone.angle, 90);
});

test('cloneAnnotationData returns a new object, not the same reference', () => {
  const annotation = makeAnnotation();
  const clone = cloneAnnotationData(annotation);
  assert.notEqual(clone, annotation);
});

// ---------------------------------------------------------------------------
// cloneAnnotationStyle
// ---------------------------------------------------------------------------

test('cloneAnnotationStyle omits id, x, and y', () => {
  const annotation = makeAnnotation({ id: 'arrow-abc', x: 0.3, y: 0.7 });
  const style = cloneAnnotationStyle(annotation);
  assert.equal('id' in style, false);
  assert.equal('x' in style, false);
  assert.equal('y' in style, false);
});

test('cloneAnnotationStyle retains type, color, and scale', () => {
  const annotation = makeAnnotation({ type: 'arrow', color: '#ff0000', scale: 2 });
  const style = cloneAnnotationStyle(annotation);
  assert.equal(style.type, 'arrow');
  assert.equal(style.color, '#ff0000');
  assert.equal(style.scale, 2);
});

// ---------------------------------------------------------------------------
// createAnnotation
// ---------------------------------------------------------------------------

test('createAnnotation generates an id starting with "arrow-"', () => {
  const annotation = createAnnotation({ type: 'arrowhead', color: '#ffffff' });
  assert.match(annotation.id, /^arrow-/);
});

test('createAnnotation assigns provided type and color', () => {
  const annotation = createAnnotation({ type: 'mask', color: '#000000' });
  assert.equal(annotation.type, 'mask');
  assert.equal(annotation.color, '#000000');
});

test('createAnnotation defaults x and y to 0.5', () => {
  const annotation = createAnnotation({ type: 'arrowhead', color: '#fff' });
  assert.equal(annotation.x, 0.5);
  assert.equal(annotation.y, 0.5);
});

test('createAnnotation uses provided initialX and initialY', () => {
  const annotation = createAnnotation({ type: 'arrowhead', color: '#fff', initialX: 0.2, initialY: 0.8 });
  assert.equal(annotation.x, 0.2);
  assert.equal(annotation.y, 0.8);
});

test('createAnnotation inherits angle and scale from referenceArrowhead', () => {
  const ref = makeAnnotation({ angle: 135, scale: 2 });
  const annotation = createAnnotation({ type: 'arrowhead', color: '#fff', referenceArrowhead: ref });
  assert.equal(annotation.angle, 135);
  assert.equal(annotation.scale, 2);
});

test('createAnnotation cancels panel rotation so the default orientation stays level on screen', () => {
  const tilted = createAnnotation({ type: 'asterisk', color: '#fff', panelRotation: 12.5 });
  assert.equal(tilted.angle, 347.5);
  const negative = createAnnotation({ type: 'arrow', color: '#fff', panelRotation: -30 });
  assert.equal(negative.angle, 30);
  const level = createAnnotation({ type: 'arrowhead', color: '#fff' });
  assert.equal(level.angle, 0);
});

test('createAnnotation keeps the reference angle even when the panel is rotated', () => {
  const ref = makeAnnotation({ angle: 135, scale: 2 });
  const annotation = createAnnotation({ type: 'arrowhead', color: '#fff', referenceArrowhead: ref, panelRotation: 20 });
  assert.equal(annotation.angle, 135);
});

test('createAnnotation style overrides referenceArrowhead values', () => {
  const ref = makeAnnotation({ angle: 135, scale: 2 });
  const style = { angle: 45, scale: 0.5 };
  const annotation = createAnnotation({ type: 'arrowhead', color: '#fff', referenceArrowhead: ref, style });
  assert.equal(annotation.angle, 45);
  assert.equal(annotation.scale, 0.5);
});

test('createAnnotation generates unique ids on consecutive calls', () => {
  const a = createAnnotation({ type: 'arrowhead', color: '#fff' });
  const b = createAnnotation({ type: 'arrowhead', color: '#fff' });
  assert.notEqual(a.id, b.id);
});

// ---------------------------------------------------------------------------
// getReferenceAnnotation
// ---------------------------------------------------------------------------

test('getReferenceAnnotation returns null when panel has no arrows', () => {
  const result = getReferenceAnnotation({ arrows: [] }, null, 'arrowhead');
  assert.equal(result, null);
});

test('getReferenceAnnotation returns the selected annotation when its type matches', () => {
  const arrows = [
    makeAnnotation({ id: 'arrow-1', type: 'arrowhead' }),
    makeAnnotation({ id: 'arrow-2', type: 'arrowhead' }),
  ];
  const result = getReferenceAnnotation({ arrows }, 'arrow-1', 'arrowhead');
  assert.equal(result.id, 'arrow-1');
});

test('getReferenceAnnotation skips selected annotation when type does not match', () => {
  const arrows = [
    makeAnnotation({ id: 'arrow-1', type: 'mask' }),
    makeAnnotation({ id: 'arrow-2', type: 'arrowhead' }),
  ];
  const result = getReferenceAnnotation({ arrows }, 'arrow-1', 'arrowhead');
  assert.equal(result.id, 'arrow-2');
});

test('getReferenceAnnotation returns the last matching annotation when none is selected', () => {
  const arrows = [
    makeAnnotation({ id: 'arrow-1', type: 'arrowhead' }),
    makeAnnotation({ id: 'arrow-2', type: 'arrowhead' }),
  ];
  const result = getReferenceAnnotation({ arrows }, null, 'arrowhead');
  assert.equal(result.id, 'arrow-2');
});

test('getReferenceAnnotation returns null when no annotation matches the type', () => {
  const arrows = [makeAnnotation({ id: 'arrow-1', type: 'mask' })];
  const result = getReferenceAnnotation({ arrows }, null, 'arrowhead');
  assert.equal(result, null);
});

// ---------------------------------------------------------------------------
// getSelectedArrow
// ---------------------------------------------------------------------------

test('getSelectedArrow returns null when getSelectedPanel returns null', () => {
  const state = { selectedArrowId: 'arrow-1' };
  const result = getSelectedArrow(state, () => null);
  assert.equal(result, null);
});

test('getSelectedArrow returns null when no arrow id matches', () => {
  const panel = { arrows: [makeAnnotation({ id: 'arrow-other' })] };
  const state = { selectedArrowId: 'arrow-1' };
  const result = getSelectedArrow(state, () => panel);
  assert.equal(result, null);
});

test('getSelectedArrow returns the matching arrow', () => {
  const target = makeAnnotation({ id: 'arrow-1' });
  const panel = { arrows: [target, makeAnnotation({ id: 'arrow-2' })] };
  const state = { selectedArrowId: 'arrow-1' };
  const result = getSelectedArrow(state, () => panel);
  assert.equal(result.id, 'arrow-1');
});
