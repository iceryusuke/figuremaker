const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/core/panel_transform.js');

const { getEffectiveDpi } = window.PanelTransform;

function panel(w, h, scale = 1) {
  return { w, h, scale, ox: 0, oy: 0, rotation: 0 };
}

test('an image shown at its own pixel size keeps the output DPI', () => {
  assert.equal(getEffectiveDpi(panel(500, 500), 500, 500, 300), 300);
});

test('enlarging the image lowers the effective DPI by the same factor', () => {
  // 512 px CT in a 1024 px cell is drawn at 2x: half the detail per printed inch.
  assert.equal(getEffectiveDpi(panel(512, 512), 1024, 1024, 600), 300);
  // Zooming the panel 150% on top of that.
  assert.equal(getEffectiveDpi(panel(512, 512, 1.5), 1024, 1024, 600), 200);
});

test('a large image shrunk into the cell exceeds the output DPI', () => {
  assert.equal(getEffectiveDpi(panel(4000, 3000), 1000, 750, 300), 1200);
});

test('the image covers the cell, so the tighter axis decides the scale', () => {
  // A wide 1000x500 image in a square 500 cell is scaled by 1 (height fits), not 0.5.
  assert.equal(getEffectiveDpi(panel(1000, 500), 500, 500, 300), 300);
});
