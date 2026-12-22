// ============================================================================
// TIFF decoder helpers
// ----------------------------------------------------------------------------
// TIFF is hard to handle reliably with browser standards alone, so
// a minimal decode is done only at load time and the result goes down the same PNG path as normal images.
// Targets single-image, strip-based, 8/16-bit Gray / RGB files;
// compression: uncompressed / PackBits / LZW (including Predictor 2).
// ============================================================================

window.TiffDecoder = (() => {
  const TIFF_EXTENSION_PATTERN = /\.tiff?$/i;
  const TYPE_SIZES = {
    1: 1, // BYTE
    3: 2, // SHORT
    4: 4, // LONG
  };

  const TAGS = {
    imageWidth: 256,
    imageLength: 257,
    bitsPerSample: 258,
    compression: 259,
    photometricInterpretation: 262,
    stripOffsets: 273,
    samplesPerPixel: 277,
    rowsPerStrip: 278,
    stripByteCounts: 279,
    planarConfiguration: 284,
    predictor: 317,
  };

  // Read only the tags actually used for decoding. Real files almost always contain incidental tags such as
  // resolution (RATIONAL), creation date and software name (ASCII) or an ICC profile (UNDEFINED);
  // their values are not needed, so skip them. Reading them would fail on unsupported types.
  const DECODE_TAGS = new Set(Object.values(TAGS));

  function isTiffFile(file) {
    if (!file) return false;
    if (file.type && /image\/tiff?/i.test(file.type)) return true;
    return Boolean(file.name && TIFF_EXTENSION_PATTERN.test(file.name));
  }

  function readTypeValue(view, offset, type, littleEndian) {
    if (type === 1) return view.getUint8(offset);
    if (type === 3) return view.getUint16(offset, littleEndian);
    if (type === 4) return view.getUint32(offset, littleEndian);
    throw new Error('Unsupported TIFF field type.');
  }

  function readFieldValues(view, entryOffset, type, count, littleEndian) {
    const typeSize = TYPE_SIZES[type];
    if (!typeSize) throw new Error('Unsupported TIFF field type.');

    const byteLength = typeSize * count;
    const valueOffset = byteLength <= 4
      ? entryOffset + 8
      : view.getUint32(entryOffset + 8, littleEndian);
    const values = [];

    for (let index = 0; index < count; index += 1) {
      values.push(readTypeValue(view, valueOffset + (index * typeSize), type, littleEndian));
    }

    return values;
  }

  function readIfd(view, offset, littleEndian) {
    const entryCount = view.getUint16(offset, littleEndian);
    const tags = new Map();

    for (let index = 0; index < entryCount; index += 1) {
      const entryOffset = offset + 2 + (index * 12);
      const tag = view.getUint16(entryOffset, littleEndian);
      if (!DECODE_TAGS.has(tag)) continue;

      const type = view.getUint16(entryOffset + 2, littleEndian);
      if (!TYPE_SIZES[type]) continue;

      const count = view.getUint32(entryOffset + 4, littleEndian);
      tags.set(tag, readFieldValues(view, entryOffset, type, count, littleEndian));
    }

    return tags;
  }

  function getTagValues(tags, tag, fallback = []) {
    return tags.get(tag) || fallback;
  }

  function getScalarTagValue(tags, tag, fallback = null) {
    const values = getTagValues(tags, tag);
    return values.length ? values[0] : fallback;
  }

  function decodePackBits(data, expectedLength) {
    const output = new Uint8Array(expectedLength);
    let sourceIndex = 0;
    let targetIndex = 0;

    while (sourceIndex < data.length && targetIndex < expectedLength) {
      const header = (data[sourceIndex] << 24) >> 24;
      sourceIndex += 1;

      if (header >= 0) {
        const length = header + 1;
        output.set(data.subarray(sourceIndex, sourceIndex + length), targetIndex);
        sourceIndex += length;
        targetIndex += length;
        continue;
      }

      if (header === -128) continue;

      const repeatCount = 1 - header;
      const value = data[sourceIndex];
      sourceIndex += 1;
      output.fill(value, targetIndex, targetIndex + repeatCount);
      targetIndex += repeatCount;
    }

    if (targetIndex < expectedLength) {
      throw new Error('TIFF strip decode ended early.');
    }

    return output;
  }

  // TIFF LZW. Unlike GIF, codes are packed MSB first and the code width grows one code early (early change).
  // The dictionary reserves 256=Clear / 257=EndOfInformation and registers from 258.
  function decodeLzw(data, expectedLength) {
    const CLEAR_CODE = 256;
    const END_OF_INFORMATION_CODE = 257;

    const output = new Uint8Array(expectedLength);
    let targetIndex = 0;

    let dictionary = [];
    let codeWidth = 9;
    let previous = null;

    function resetDictionary() {
      dictionary = new Array(258);
      for (let index = 0; index < 256; index += 1) dictionary[index] = [index];
      codeWidth = 9;
      previous = null;
    }

    let bitBuffer = 0;
    let bitCount = 0;
    let sourceIndex = 0;

    function readCode() {
      while (bitCount < codeWidth) {
        if (sourceIndex >= data.length) return END_OF_INFORMATION_CODE;
        bitBuffer = ((bitBuffer << 8) | data[sourceIndex]) >>> 0;
        sourceIndex += 1;
        bitCount += 8;
      }

      const code = (bitBuffer >>> (bitCount - codeWidth)) & ((1 << codeWidth) - 1);
      bitCount -= codeWidth;
      bitBuffer &= (1 << bitCount) - 1;
      return code;
    }

    resetDictionary();

    for (;;) {
      const code = readCode();
      if (code === END_OF_INFORMATION_CODE) break;

      if (code === CLEAR_CODE) {
        resetDictionary();
        continue;
      }

      let entry;
      if (dictionary[code]) {
        entry = dictionary[code];
      } else if (previous) {
        // A code for the previous string plus its first element can appear before it is registered (KwKwK).
        entry = previous.concat(previous[0]);
      } else {
        throw new Error('TIFF LZW stream is corrupt.');
      }

      for (let index = 0; index < entry.length && targetIndex < expectedLength; index += 1) {
        output[targetIndex] = entry[index];
        targetIndex += 1;
      }

      if (previous) {
        dictionary.push(previous.concat(entry[0]));
        if (dictionary.length === 511) codeWidth = 10;
        else if (dictionary.length === 1023) codeWidth = 11;
        else if (dictionary.length === 2047) codeWidth = 12;
      }

      previous = entry;
      if (targetIndex >= expectedLength) break;
    }

    if (targetIndex < expectedLength) {
      throw new Error('TIFF strip decode ended early.');
    }

    return output;
  }

  // Predictor 2 stores differences from the previous pixel on each row. Restore by adding back in the same order.
  function undoHorizontalPredictor(data, width, rowCount, samplesPerPixel) {
    for (let row = 0; row < rowCount; row += 1) {
      const rowOffset = row * width * samplesPerPixel;
      for (let column = 1; column < width; column += 1) {
        for (let sample = 0; sample < samplesPerPixel; sample += 1) {
          const index = rowOffset + (column * samplesPerPixel) + sample;
          data[index] = (data[index] + data[index - samplesPerPixel]) & 0xFF;
        }
      }
    }
  }

  function sample16ToByte(data, offset, littleEndian) {
    const low = data[offset];
    const high = data[offset + 1];
    return littleEndian ? high : low;
  }

  function sampleToByte(data, offset, bitsPerSample, littleEndian) {
    if (bitsPerSample === 8) return data[offset];
    if (bitsPerSample === 16) return sample16ToByte(data, offset, littleEndian);
    throw new Error('Unsupported TIFF bit depth.');
  }

  function decodeStripIntoRgba(options) {
    const {
      data,
      littleEndian,
      output,
      outputWidth,
      rowStart,
      rowCount,
      width,
      photometricInterpretation,
      samplesPerPixel,
      bitsPerSample,
    } = options;

    const bytesPerSample = bitsPerSample[0] / 8;
    const bytesPerPixel = samplesPerPixel * bytesPerSample;

    for (let row = 0; row < rowCount; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const sourceOffset = ((row * width) + column) * bytesPerPixel;
        const outputOffset = (((rowStart + row) * outputWidth) + column) * 4;

        if (photometricInterpretation === 2) {
          output[outputOffset] = sampleToByte(data, sourceOffset, bitsPerSample[0], littleEndian);
          output[outputOffset + 1] = sampleToByte(data, sourceOffset + bytesPerSample, bitsPerSample[1], littleEndian);
          output[outputOffset + 2] = sampleToByte(data, sourceOffset + (bytesPerSample * 2), bitsPerSample[2], littleEndian);
          output[outputOffset + 3] = samplesPerPixel >= 4
            ? sampleToByte(data, sourceOffset + (bytesPerSample * 3), bitsPerSample[3] || bitsPerSample[0], littleEndian)
            : 255;
          continue;
        }

        const gray = sampleToByte(data, sourceOffset, bitsPerSample[0], littleEndian);
        const normalizedGray = photometricInterpretation === 0 ? 255 - gray : gray;
        output[outputOffset] = normalizedGray;
        output[outputOffset + 1] = normalizedGray;
        output[outputOffset + 2] = normalizedGray;
        output[outputOffset + 3] = samplesPerPixel >= 2
          ? sampleToByte(data, sourceOffset + bytesPerSample, bitsPerSample[1] || bitsPerSample[0], littleEndian)
          : 255;
      }
    }
  }

  function decode(buffer) {
    const view = new DataView(buffer);
    const byteOrder = String.fromCharCode(view.getUint8(0), view.getUint8(1));
    const littleEndian = byteOrder === 'II';

    if (!littleEndian && byteOrder !== 'MM') {
      throw new Error('Invalid TIFF byte order.');
    }

    if (view.getUint16(2, littleEndian) !== 42) {
      throw new Error('Invalid TIFF signature.');
    }

    const firstIfdOffset = view.getUint32(4, littleEndian);
    const tags = readIfd(view, firstIfdOffset, littleEndian);

    const width = getScalarTagValue(tags, TAGS.imageWidth);
    const height = getScalarTagValue(tags, TAGS.imageLength);
    const compression = getScalarTagValue(tags, TAGS.compression, 1);
    const photometricInterpretation = getScalarTagValue(tags, TAGS.photometricInterpretation, 2);
    const samplesPerPixel = getScalarTagValue(tags, TAGS.samplesPerPixel, photometricInterpretation === 2 ? 3 : 1);
    const bitsPerSample = getTagValues(tags, TAGS.bitsPerSample, [8]);
    const rowsPerStrip = getScalarTagValue(tags, TAGS.rowsPerStrip, height);
    const stripOffsets = getTagValues(tags, TAGS.stripOffsets);
    const stripByteCounts = getTagValues(tags, TAGS.stripByteCounts);
    const planarConfiguration = getScalarTagValue(tags, TAGS.planarConfiguration, 1);
    const predictor = getScalarTagValue(tags, TAGS.predictor, 1);

    if (!(width > 0) || !(height > 0)) {
      throw new Error('Invalid TIFF dimensions.');
    }

    if (planarConfiguration !== 1) {
      throw new Error('Planar TIFF is not supported yet.');
    }

    if (![1, 2].includes(predictor)) {
      throw new Error('Predicted TIFF compression is not supported yet.');
    }

    if (![0, 1, 2].includes(photometricInterpretation)) {
      throw new Error('Unsupported TIFF color format.');
    }

    if (![1, 5, 32773].includes(compression)) {
      throw new Error('Unsupported TIFF compression.');
    }

    if (!stripOffsets.length || !stripByteCounts.length || stripOffsets.length !== stripByteCounts.length) {
      throw new Error('Invalid TIFF strip data.');
    }

    const normalizedBitsPerSample = bitsPerSample.length === 1
      ? Array.from({ length: samplesPerPixel }, () => bitsPerSample[0])
      : bitsPerSample;

    const all8Or16Bit = normalizedBitsPerSample.every((value) => value === 8 || value === 16);
    const sameBitDepth = normalizedBitsPerSample.every((value) => value === normalizedBitsPerSample[0]);

    if (!all8Or16Bit || !sameBitDepth) {
      throw new Error('Unsupported TIFF bit depth.');
    }

    const bytesPerSample = normalizedBitsPerSample[0] / 8;
    const bytesPerPixel = bytesPerSample * samplesPerPixel;

    if (predictor === 2 && normalizedBitsPerSample[0] !== 8) {
      throw new Error('Predicted TIFF compression is not supported yet.');
    }

    const rgba = new Uint8ClampedArray(width * height * 4);

    let rowStart = 0;
    for (let index = 0; index < stripOffsets.length && rowStart < height; index += 1) {
      const byteOffset = stripOffsets[index];
      const byteCount = stripByteCounts[index];
      const stripRows = Math.min(rowsPerStrip, height - rowStart);
      const expectedByteLength = width * stripRows * bytesPerPixel;
      const source = new Uint8Array(buffer, byteOffset, byteCount);
      let decoded = source;
      if (compression === 32773) decoded = decodePackBits(source, expectedByteLength);
      else if (compression === 5) decoded = decodeLzw(source, expectedByteLength);

      if (decoded.length < expectedByteLength) {
        throw new Error('Incomplete TIFF strip data.');
      }

      if (predictor === 2) {
        // When uncompressed, decoded points at the input buffer itself, so copy it before rewriting.
        if (decoded === source) decoded = source.slice();
        undoHorizontalPredictor(decoded, width, stripRows, samplesPerPixel);
      }

      decodeStripIntoRgba({
        bitsPerSample: normalizedBitsPerSample,
        data: decoded,
        littleEndian,
        output: rgba,
        outputWidth: width,
        photometricInterpretation,
        rowCount: stripRows,
        rowStart,
        samplesPerPixel,
        width,
      });

      rowStart += stripRows;
    }

    return { width, height, data: rgba };
  }

  function renderToPngDataUrl(buffer) {
    const decoded = decode(buffer);
    const canvas = document.createElement('canvas');
    canvas.width = decoded.width;
    canvas.height = decoded.height;

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');

    const imageData = context.createImageData(decoded.width, decoded.height);
    imageData.data.set(decoded.data);
    context.putImageData(imageData, 0, 0);

    return {
      height: decoded.height,
      src: canvas.toDataURL('image/png'),
      width: decoded.width,
    };
  }

  return {
    decode,
    isTiffFile,
    renderToPngDataUrl,
  };
})();
