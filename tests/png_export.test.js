const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../src/features/export/png_export.js');

const { createPngBlobWithDpi } = window.PngExport;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let crc = n;
    for (let k = 0; k < 8; k += 1) {
      crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    table[n] = crc >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildChunk(type, data) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk.set(Uint8Array.from(type, (char) => char.charCodeAt(0)), 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

// Build a PNG whose chunk structure is valid — the injector only walks lengths and
// types, so the IDAT payload does not need to be real compressed image data.
function buildPng(chunks) {
  const parts = [Uint8Array.from(SIGNATURE), ...chunks.map(([type, data]) => buildChunk(type, data))];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

const IHDR_DATA = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]); // 1x1 RGBA

function basePng(extraChunks = []) {
  return buildPng([
    ['IHDR', IHDR_DATA],
    ...extraChunks,
    ['IDAT', new Uint8Array([1, 2, 3, 4])],
    ['IEND', new Uint8Array(0)],
  ]);
}

// Minimal canvas stand-in: toBlob just hands back the prepared PNG bytes.
function stubCanvas(bytes) {
  return {
    toBlob(callback, type) {
      callback(new Blob([bytes], { type }));
    },
  };
}

function parseChunks(bytes) {
  const chunks = [];
  let offset = SIGNATURE.length;
  while (offset < bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset);
    const dataLength = view.getUint32(0, false);
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    chunks.push({
      type,
      data: bytes.slice(offset + 8, offset + 8 + dataLength),
      crc: view.getUint32(8 + dataLength, false),
      crcInput: bytes.slice(offset + 4, offset + 8 + dataLength),
    });
    offset += dataLength + 12;
  }
  return chunks;
}

async function exportChunks(bytes, dpi) {
  const blob = await createPngBlobWithDpi(stubCanvas(bytes), dpi);
  return parseChunks(new Uint8Array(await blob.arrayBuffer()));
}

function readPhys(chunk) {
  const view = new DataView(chunk.data.buffer, chunk.data.byteOffset);
  return { x: view.getUint32(0, false), y: view.getUint32(4, false), unit: chunk.data[8] };
}

test('writes pHYs in pixels per metre for the requested DPI', async () => {
  for (const [dpi, ppm] of [[72, 2835], [300, 11811], [600, 23622]]) {
    const chunks = await exportChunks(basePng(), dpi);
    const phys = chunks.filter((chunk) => chunk.type === 'pHYs');
    assert.equal(phys.length, 1);
    assert.deepEqual(readPhys(phys[0]), { x: ppm, y: ppm, unit: 1 }); // unit 1 = metre
  }
});

test('places pHYs directly after IHDR with a valid CRC', async () => {
  const chunks = await exportChunks(basePng(), 300);
  assert.deepEqual(chunks.map((chunk) => chunk.type), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  const phys = chunks[1];
  assert.equal(phys.data.length, 9);
  assert.equal(phys.crc, crc32(phys.crcInput));
});

test('replaces an existing pHYs instead of appending a second one', async () => {
  const stale = new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1]); // 2835 ppm = 72dpi
  const chunks = await exportChunks(basePng([['pHYs', stale]]), 600);
  assert.deepEqual(chunks.map((chunk) => chunk.type), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.equal(readPhys(chunks[1]).x, 23622);
});

test('keeps other ancillary chunks and their order', async () => {
  const chunks = await exportChunks(basePng([['gAMA', new Uint8Array([0, 1, 0x86, 0xa0])]]), 300);
  assert.deepEqual(chunks.map((chunk) => chunk.type), ['IHDR', 'pHYs', 'gAMA', 'IDAT', 'IEND']);
});

// ---------------------------------------------------------------------------
// JPEG: the DPI goes into the JFIF APP0 density fields right after SOI.

const { createJpegBlobWithDpi } = window.PngExport;

// SOI, then whatever segments the encoder wrote; the injector only looks at the head.
function buildJpeg(segments) {
  return Uint8Array.from([0xff, 0xd8, ...segments.flat(), 0xff, 0xd9]);
}

// Chrome's canvas JPEG: JFIF 1.01 with unit 0 (aspect ratio only) and 1:1 density.
const CHROME_JFIF = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
const DQT = [0xff, 0xdb, 0x00, 0x04, 0x01, 0x02];

async function exportJpeg(bytes, dpi) {
  const blob = await createJpegBlobWithDpi(stubCanvas(bytes), dpi);
  assert.equal(blob.type, 'image/jpeg');
  return new Uint8Array(await blob.arrayBuffer());
}

function readJfifDensity(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { unit: bytes[13], x: view.getUint16(14, false), y: view.getUint16(16, false) };
}

test('sets the JFIF density to the requested DPI in inches', async () => {
  for (const dpi of [300, 600, 1200]) {
    const out = await exportJpeg(buildJpeg([CHROME_JFIF, DQT]), dpi);
    assert.equal(String.fromCharCode(...out.slice(6, 11)), 'JFIF\0');
    assert.deepEqual(readJfifDensity(out), { unit: 1, x: dpi, y: dpi }); // unit 1 = dots per inch
  }
});

test('patches JFIF in place without changing anything else', async () => {
  const input = buildJpeg([CHROME_JFIF, DQT]);
  const out = await exportJpeg(input, 300);
  assert.equal(out.length, input.length);
  const changed = [...out].map((byte, i) => (byte === input[i] ? null : i)).filter((i) => i !== null);
  assert.deepEqual(changed, [13, 14, 15, 16, 17].filter((i) => out[i] !== input[i]));
});

test('inserts a JFIF APP0 after SOI when the encoder wrote none', async () => {
  const input = buildJpeg([DQT]);
  const out = await exportJpeg(input, 600);
  assert.equal(out.length, input.length + 18);
  assert.deepEqual([...out.slice(0, 4)], [0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(String.fromCharCode(...out.slice(6, 11)), 'JFIF\0');
  assert.deepEqual(readJfifDensity(out), { unit: 1, x: 600, y: 600 });
  assert.deepEqual([...out.slice(20)], [...input.slice(2)]);
});
