// ============================================================================
// PNG export helpers
// ============================================================================

window.PngExport = (() => {
  function canvasToBlob(canvas, type) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to generate the PNG blob.'));
      }, type);
    });
  }

  function createCrcTable() {
    const table = new Uint32Array(256);

    for (let n = 0; n < 256; n += 1) {
      let crc = n;
      for (let k = 0; k < 8; k += 1) {
        crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
      }
      table[n] = crc >>> 0;
    }

    return table;
  }

  const CRC_TABLE = createCrcTable();

  function crc32(bytes) {
    let crc = 0xffffffff;

    for (let i = 0; i < bytes.length; i += 1) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunkTypeToBytes(type) {
    return Uint8Array.from(type, (char) => char.charCodeAt(0));
  }

  function writeUint32(view, offset, value) {
    view.setUint32(offset, value >>> 0, false);
  }

  function createPngChunk(type, data) {
    const typeBytes = chunkTypeToBytes(type);
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);

    writeUint32(view, 0, data.length);
    chunk.set(typeBytes, 4);
    chunk.set(data, 8);

    const crcBytes = new Uint8Array(typeBytes.length + data.length);
    crcBytes.set(typeBytes, 0);
    crcBytes.set(data, typeBytes.length);
    writeUint32(view, 8 + data.length, crc32(crcBytes));

    return chunk;
  }

  function dpiToPixelsPerMeter(dpi) {
    return Math.round(dpi / 0.0254);
  }

  function injectPngDpiMetadata(pngBytes, dpi) {
    const signatureLength = 8;
    const ppm = dpiToPixelsPerMeter(dpi);
    const pHYsData = new Uint8Array(9);
    const pHYsView = new DataView(pHYsData.buffer);

    writeUint32(pHYsView, 0, ppm);
    writeUint32(pHYsView, 4, ppm);
    pHYsData[8] = 1;

    const pHYsChunk = createPngChunk('pHYs', pHYsData);
    const chunks = [];
    chunks.push(pngBytes.slice(0, signatureLength));

    let offset = signatureLength;
    let inserted = false;

    while (offset < pngBytes.length) {
      const view = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset);
      const dataLength = view.getUint32(0, false);
      const chunkLength = dataLength + 12;
      const chunkBytes = pngBytes.slice(offset, offset + chunkLength);
      const chunkType = String.fromCharCode(
        pngBytes[offset + 4],
        pngBytes[offset + 5],
        pngBytes[offset + 6],
        pngBytes[offset + 7]
      );

      if (chunkType === 'pHYs') {
        if (!inserted) {
          chunks.push(pHYsChunk);
          inserted = true;
        }
        offset += chunkLength;
        continue;
      }

      chunks.push(chunkBytes);
      offset += chunkLength;

      if (chunkType === 'IHDR' && !inserted) {
        chunks.push(pHYsChunk);
        inserted = true;
      }
    }

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const merged = new Uint8Array(totalLength);
    let writeOffset = 0;

    chunks.forEach((chunk) => {
      merged.set(chunk, writeOffset);
      writeOffset += chunk.length;
    });

    return merged;
  }

  async function createPngBlobWithDpi(canvas, dpi) {
    const blob = await canvasToBlob(canvas, 'image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bytesWithDpi = injectPngDpiMetadata(bytes, dpi);
    return new Blob([bytesWithDpi], { type: 'image/png' });
  }

  // JPEG DPI goes into the density field of the JFIF APP0 right after SOI (unit 1 = inch, 2 bytes each for x and y).
  // Chrome's canvas writes unit 0 (aspect ratio only) and 1:1, so those 5 bytes are rewritten.
  // For encoder output without JFIF, a standard 18-byte APP0 is inserted.
  // Idea from: PhotoCraft crates/codecs/src/codecs/jpeg.rs (https://github.com/storytold/photocraft@b0622d2). Written from scratch, no code copied
  const JPEG_QUALITY = 0.95;

  function injectJpegDpiMetadata(jpegBytes, dpi) {
    const density = Math.max(1, Math.min(65535, Math.round(dpi)));
    const hasJfif = jpegBytes[2] === 0xff && jpegBytes[3] === 0xe0
      && String.fromCharCode(...jpegBytes.slice(6, 11)) === 'JFIF\0';

    if (hasJfif) {
      const patched = jpegBytes.slice();
      const view = new DataView(patched.buffer);
      patched[13] = 1;
      view.setUint16(14, density, false);
      view.setUint16(16, density, false);
      return patched;
    }

    const app0 = new Uint8Array([
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 1,
      density >> 8, density & 0xff, density >> 8, density & 0xff, 0x00, 0x00,
    ]);
    const merged = new Uint8Array(jpegBytes.length + app0.length);
    merged.set(jpegBytes.slice(0, 2), 0);
    merged.set(app0, 2);
    merged.set(jpegBytes.slice(2), 2 + app0.length);
    return merged;
  }

  async function createJpegBlobWithDpi(canvas, dpi) {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Failed to generate the JPEG blob.'));
      }, 'image/jpeg', JPEG_QUALITY);
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return new Blob([injectJpegDpiMetadata(bytes, dpi)], { type: 'image/jpeg' });
  }

  return {
    createJpegBlobWithDpi,
    createPngBlobWithDpi,
  };
})();
