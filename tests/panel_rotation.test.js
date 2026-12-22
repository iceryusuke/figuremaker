const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/panel_transform.js');
require('../src/features/annotation/annotations.js');

const {
  getAnchorDeltaFromPanelDelta,
  getPanelAnchorAtPoint,
  getPanelImageRect,
  getPanelOffsetDeltaFromScreenDelta,
  getPanelRotation,
  getPointAtPanelAnchor,
  setPanelRotation,
} = window.PanelTransform;
const {
  applyPanelTransform,
  annotationFitsWithinPanel,
  getAnnotationMetrics,
  resetPanelTransform,
} = window.Annotations;

// A 100x100 image placed in a 200x200 panel frame.
// baseScale = 2, so the image exactly fills the frame (drawX = drawY = 0, scaled = 200x200).
function makePanel(overrides = {}) {
  return {
    w: 100,
    h: 100,
    scale: 1,
    ox: 0,
    oy: 0,
    arrows: [],
    ...overrides,
  };
}

function makeAnnotation(x, y, overrides = {}) {
  return {
    id: 'arrow-1',
    x,
    y,
    type: 'arrowhead',
    color: 'white',
    angle: 0,
    ...overrides,
  };
}

const closeTo = (actual, expected, tolerance = 0.01) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`
  );
};

test('getPanelRotation treats a panel without rotation as 0 degrees', () => {
  assert.equal(getPanelRotation(makePanel()), 0);
  assert.equal(getPanelRotation(null), 0);
  assert.equal(getPanelRotation(makePanel({ rotation: Number.NaN })), 0);
  assert.equal(getPanelRotation(makePanel({ rotation: -12.5 })), -12.5);
});

test('setPanelRotation clamps to +-90 degrees and keeps one decimal', () => {
  const panel = makePanel();

  setPanelRotation(panel, 2.34);
  assert.equal(panel.rotation, 2.3);

  setPanelRotation(panel, 180);
  assert.equal(panel.rotation, 90);

  setPanelRotation(panel, -180);
  assert.equal(panel.rotation, -90);

  setPanelRotation(panel, Number.NaN);
  assert.equal(panel.rotation, -90);
});

test('panel image rect stays independent of rotation', () => {
  const upright = getPanelImageRect(makePanel(), 200, 200);
  const tilted = getPanelImageRect(makePanel({ rotation: 30 }), 200, 200);

  assert.deepEqual(upright, tilted);
  assert.equal(upright.drawX, 0);
  assert.equal(upright.scaledWidth, 200);
});

test('a panel without rotation keeps the previous anchor mapping', () => {
  const panel = makePanel({ ox: 12, oy: -8, scale: 1.5 });
  const rect = getPanelImageRect(panel, 200, 200);
  const point = getPointAtPanelAnchor(panel, 200, 200, 0.25, 0.75);

  closeTo(point.x, rect.drawX + 0.25 * rect.scaledWidth);
  closeTo(point.y, rect.drawY + 0.75 * rect.scaledHeight);
});

test('an annotation anchor follows the image when the panel is rotated', () => {
  const panel = makePanel({ rotation: 90 });

  // The rotation axis is the panel frame center. The top-right corner goes to bottom-right at 90° clockwise.
  const topRight = getPointAtPanelAnchor(panel, 200, 200, 1, 0);
  closeTo(topRight.x, 200);
  closeTo(topRight.y, 200);

  // An anchor at the frame center does not move.
  const center = getPointAtPanelAnchor(panel, 200, 200, 0.5, 0.5);
  closeTo(center.x, 100);
  closeTo(center.y, 100);
});

test('anchor and point conversions round-trip through the rotation', () => {
  const panel = makePanel({ rotation: 17.5, ox: 20, oy: -14, scale: 1.4 });
  const point = getPointAtPanelAnchor(panel, 200, 200, 0.32, 0.68);
  const anchor = getPanelAnchorAtPoint(panel, 200, 200, point.x, point.y);

  closeTo(anchor.x, 0.32, 0.001);
  closeTo(anchor.y, 0.68, 0.001);
});

test('a drag delta on screen is converted back into image space', () => {
  const panel = makePanel({ rotation: 90 });

  // On a panel tilted 90°, "40px right" on screen is "40px up" relative to the image.
  const offsetDelta = getPanelOffsetDeltaFromScreenDelta(panel, 40, 0);
  closeTo(offsetDelta.x, 0);
  closeTo(offsetDelta.y, -40);

  const anchorDelta = getAnchorDeltaFromPanelDelta(panel, 200, 200, 40, 0);
  closeTo(anchorDelta.x, 0);
  closeTo(anchorDelta.y, -0.2);
});

test('an unrotated panel converts screen deltas unchanged', () => {
  const panel = makePanel();
  const offsetDelta = getPanelOffsetDeltaFromScreenDelta(panel, 40, -25);

  assert.equal(offsetDelta.x, 40);
  assert.equal(offsetDelta.y, -25);
});

test('applyPanelTransform limits a rotation that would push an annotation outside the panel', () => {
  const panel = makePanel({ arrows: [makeAnnotation(0.06, 0.06)] });

  applyPanelTransform(panel, 200, 200, () => {
    setPanelRotation(panel, 45);
  });

  assert.ok(Math.abs(panel.rotation) < 45, `rotation was not constrained: ${panel.rotation}`);
  assert.ok(panel.rotation > 0, `rotation should still move toward 45: ${panel.rotation}`);
  assert.ok(panel.arrows.every((arrow) => annotationFitsWithinPanel(arrow, 200, 200, panel)));
});

test('applyPanelTransform keeps a rotation that every annotation can follow', () => {
  const panel = makePanel({ arrows: [makeAnnotation(0.5, 0.5)] });

  applyPanelTransform(panel, 200, 200, () => {
    setPanelRotation(panel, 12);
  });

  assert.equal(panel.rotation, 12);
});

test('applyPanelTransform still constrains zoom and offset on an unrotated panel', () => {
  const panel = makePanel({ arrows: [makeAnnotation(0.5, 0.5)] });

  applyPanelTransform(panel, 200, 200, () => {
    panel.ox = 400;
  });

  assert.ok(panel.ox < 400, `offset was not constrained: ${panel.ox}`);
  assert.equal(getPanelRotation(panel), 0);
  assert.ok(panel.arrows.every((arrow) => annotationFitsWithinPanel(arrow, 200, 200, panel)));
});

test('resetPanelTransform returns a panel to its imported zoom, offset and tilt', () => {
  const panel = makePanel({ scale: 2.4, ox: 37, oy: -18, rotation: -6.5 });

  assert.equal(resetPanelTransform(panel, 200, 200), true);
  assert.equal(panel.scale, 1);
  assert.equal(panel.ox, 0);
  assert.equal(panel.oy, 0);
  assert.equal(getPanelRotation(panel), 0);
});

test('resetPanelTransform reports no change when the panel is already untouched', () => {
  const panel = makePanel();

  assert.equal(resetPanelTransform(panel, 200, 200), false);
  assert.equal(resetPanelTransform(null, 200, 200), false);
});

test('resetPanelTransform keeps annotations and pulls them back with the image', () => {
  const panel = makePanel({ scale: 2, ox: 30, oy: 0, rotation: 8, arrows: [makeAnnotation(0.5, 0.5)] });

  assert.equal(resetPanelTransform(panel, 200, 200), true);
  assert.equal(panel.arrows.length, 1);
  assert.equal(panel.scale, 1);
  assert.ok(panel.arrows.every((arrow) => annotationFitsWithinPanel(arrow, 200, 200, panel)));
});

test('annotation display angle follows the panel tilt', () => {
  const annotation = makeAnnotation(0.5, 0.5, { angle: 20 });

  assert.equal(getAnnotationMetrics(annotation, 200, 200, makePanel()).displayAngle, 20);
  assert.equal(getAnnotationMetrics(annotation, 200, 200, makePanel({ rotation: 15 })).displayAngle, 35);
  assert.equal(getAnnotationMetrics(annotation, 200, 200, makePanel({ rotation: -7.5 })).displayAngle, 12.5);
  // Drawing without a panel (annotations on the whole figure) adds no tilt.
  assert.equal(getAnnotationMetrics(annotation, 200, 200, null).displayAngle, 20);
});

test('annotation bounding box grows with the panel tilt', () => {
  const annotation = makeAnnotation(0.5, 0.5, { angle: 0 });
  const upright = getAnnotationMetrics(annotation, 200, 200, makePanel());
  const tilted = getAnnotationMetrics(annotation, 200, 200, makePanel({ rotation: 45 }));

  closeTo(upright.bboxHeight, upright.outerHeight);
  // At 45° the bounding box grows to (w + h) / sqrt(2). This shows the direction has changed.
  closeTo(tilted.bboxHeight, (tilted.outerWidth + tilted.outerHeight) / Math.SQRT2);
  closeTo(tilted.angleRad, Math.PI / 4);
});
