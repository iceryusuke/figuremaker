const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/panel_transform.js');
require('../src/features/annotation/annotations.js');

const { getAnnotationMetrics, transferAnnotationAppearance } = window.Annotations;

// A 100x100 image in a 200x200 frame. baseScale = 2, so the image fills the frame (short side 200px).
function makePanel(overrides = {}) {
  return { w: 100, h: 100, scale: 1, ox: 0, oy: 0, arrows: [], ...overrides };
}

function makeAsterisk(overrides = {}) {
  return { id: 'a', type: 'asterisk', x: 0.5, y: 0.5, angle: 0, scale: 1, widthScale: 0.2, heightScale: 0.2, ...overrides };
}

// Duplicating an asterisk on a 90°-tilted panel and carrying it to the neighbor changed its scale and
// direction on crossing: size is a ratio of the image's short side, and angle is image-relative.
test('transferAnnotationAppearance keeps the on-screen size when the target image is larger', () => {
  const source = { panel: makePanel(), width: 200, height: 200 };
  // The destination is zoomed 1.5x (short side 300px)
  const target = { panel: makePanel({ scale: 1.5 }), width: 200, height: 200 };
  const annotation = makeAsterisk();
  const before = getAnnotationMetrics(annotation, source.width, source.height, source.panel);
  transferAnnotationAppearance(annotation, source, target);
  const after = getAnnotationMetrics(annotation, target.width, target.height, target.panel);
  assert.ok(Math.abs(after.totalWidth - before.totalWidth) <= 1, `${before.totalWidth} -> ${after.totalWidth}`);
  assert.ok(Math.abs(after.totalHeight - before.totalHeight) <= 1);
  assert.ok(Math.abs(annotation.widthScale - 0.2 / 1.5) < 0.001);
});

test('transferAnnotationAppearance keeps the on-screen size when the target cell is a different shape', () => {
  // Source: a 100x100 image in a 400x200 wide cell (baseScale 4, short side 400); destination 200x200 (200)
  const source = { panel: makePanel(), width: 400, height: 200 };
  const target = { panel: makePanel(), width: 200, height: 200 };
  const annotation = makeAsterisk({ widthScale: 0.1, heightScale: 0.1 });
  const before = getAnnotationMetrics(annotation, source.width, source.height, source.panel);
  transferAnnotationAppearance(annotation, source, target);
  const after = getAnnotationMetrics(annotation, target.width, target.height, target.panel);
  assert.equal(after.totalWidth, before.totalWidth);
  assert.equal(annotation.widthScale, 0.2);
});

test('transferAnnotationAppearance keeps the on-screen orientation across differently tilted panels', () => {
  // An annotation that looked level on a 90°-tilted panel (angle = -90 -> 270), moved to a panel with tilt 0
  const source = { panel: makePanel({ rotation: 90 }), width: 200, height: 200 };
  const target = { panel: makePanel(), width: 200, height: 200 };
  const annotation = makeAsterisk({ angle: 270 });
  const before = getAnnotationMetrics(annotation, source.width, source.height, source.panel);
  transferAnnotationAppearance(annotation, source, target);
  const after = getAnnotationMetrics(annotation, target.width, target.height, target.panel);
  assert.equal(((before.displayAngle % 360) + 360) % 360, 0);
  assert.equal(((after.displayAngle % 360) + 360) % 360, 0);
  assert.equal(annotation.angle, 0);
  // Same short side, so the size does not change
  assert.equal(annotation.widthScale, 0.2);
});

test('transferAnnotationAppearance scales arrow head length and stroke width too', () => {
  const source = { panel: makePanel(), width: 200, height: 200 };
  const target = { panel: makePanel({ scale: 2 }), width: 200, height: 200 };
  const annotation = { id: 'b', type: 'arrow', x: 0.5, y: 0.5, angle: 0, scale: 1, widthScale: 0.4, heightScale: 0.12, headLengthScale: 0.1, strokeWidthScale: 0.012 };
  const before = getAnnotationMetrics(annotation, source.width, source.height, source.panel);
  transferAnnotationAppearance(annotation, source, target);
  const after = getAnnotationMetrics(annotation, target.width, target.height, target.panel);
  assert.ok(Math.abs(after.totalWidth - before.totalWidth) <= 1);
  assert.ok(Math.abs(after.headLength - before.headLength) <= 1);
  assert.ok(Math.abs(after.strokeWidth - before.strokeWidth) <= 1);
});

test('transferAnnotationAppearance is a no-op between identical panels', () => {
  const source = { panel: makePanel(), width: 200, height: 200 };
  const annotation = makeAsterisk({ angle: 15 });
  transferAnnotationAppearance(annotation, source, { ...source, panel: makePanel() });
  assert.equal(annotation.widthScale, 0.2);
  assert.equal(annotation.angle, 15);
});
