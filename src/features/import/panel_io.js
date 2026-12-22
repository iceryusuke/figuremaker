// ============================================================================
// Panel I/O helpers
// ============================================================================

window.PanelIO = (() => {
  const imageCache = new Map();
  const IMAGE_FILE_EXTENSION_PATTERN = /\.(avif|bmp|gif|heic|heif|jpeg|jpg|png|svg|tif|tiff|webp)$/i;

  function isImageLikeFile(file) {
    if (!file) return false;
    if (file.type && file.type.startsWith('image/')) return true;
    if (file.name && IMAGE_FILE_EXTENSION_PATTERN.test(file.name)) return true;
    return false;
  }

  function normalizeImageFile(file, index = 0) {
    if (!isImageLikeFile(file)) return null;
    if (file.name) return file;

    const rawExtension = file.type && file.type.includes('/')
      ? file.type.split('/')[1]
      : 'png';
    const extension = rawExtension || 'png';
    const normalizedType = file.type || `image/${extension}`;
    return new File([file], `pasted-image-${Date.now()}-${index}.${extension}`, { type: normalizedType });
  }

  function extractImageFiles(fileList) {
    return Array.from(fileList || [])
      .map((file, index) => normalizeImageFile(file, index))
      .filter(Boolean);
  }

  function extractImageFilesFromDataTransfer(dataTransfer) {
    if (!dataTransfer) return [];

    const fromItems = Array.from(dataTransfer.items || [])
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .map((file, index) => normalizeImageFile(file, index))
      .filter(Boolean);

    if (fromItems.length) return fromItems;
    return extractImageFiles(dataTransfer.files);
  }

  function extractImageFilesFromClipboard(event) {
    return extractImageFilesFromDataTransfer(event.clipboardData);
  }

  function hasImageFileData(dataTransfer) {
    if (!dataTransfer) return false;
    const transferTypes = Array.from(dataTransfer.types || []);
    const hasFileLikeTransfer = transferTypes.includes('Files');

    return Array.from(dataTransfer.items || []).some((item) => item.kind === 'file' && (!item.type || item.type.startsWith('image/')))
      || Array.from(dataTransfer.files || []).some((file) => isImageLikeFile(file))
      // Safari can expose dragged local files as just "Files" until drop.
      || hasFileLikeTransfer;
  }

  function getPanelImage(src) {
    let image = imageCache.get(src);
    if (!image) {
      image = new Image();
      image.src = src;
      imageCache.set(src, image);
    }
    return image;
  }

  function releasePanel(panelData) {
    if (!panelData?.src) return;
    imageCache.delete(panelData.src);
    thumbnailCache.delete(panelData.src);
  }

  // Downscaled version for the 32px thumbnails in the panel list. Created once per image and reused.
  // Passing the original data URL (several MB) to the list's <img> means re-parsing that string as HTML on
  // every list rebuild (every click that selects a panel),
  // which cost 150 ms per click with 9 large photos.
  const THUMBNAIL_SIDE = 128;
  const thumbnailCache = new Map();

  function getPanelThumbnail(src) {
    const cached = thumbnailCache.get(src);
    if (cached) return cached;
    const image = getPanelImage(src);
    // Right after Undo restores a deleted panel it may still be loading. Use the original then; build it on the next render
    if (!image.complete || !image.naturalWidth) return src;
    const ratio = Math.min(1, THUMBNAIL_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const thumbnail = canvas.toDataURL('image/png');
    thumbnailCache.set(src, thumbnail);
    return thumbnail;
  }

  function hydratePanel(panelData) {
    return {
      img: getPanelImage(panelData.src),
      name: panelData.name,
      w: panelData.w,
      h: panelData.h,
      src: panelData.src,
      // Dropping the serial number would make the "original order" unknown as soon as you Undo
      importSeq: Number.isFinite(panelData.importSeq) ? panelData.importSeq : nextImportSeq(),
      // Position at load time (where "restore the original order" returns to). Absent in old data
      importSlot: Number.isInteger(panelData.importSlot) ? panelData.importSlot : undefined,
      colorMode: panelData.colorMode,
      scale: panelData.scale,
      ox: panelData.ox,
      oy: panelData.oy,
      rotation: Number.isFinite(panelData.rotation) ? panelData.rotation : 0,
      // Per-panel label color. If absent, follow the color under "Display" (absent in old data)
      labelColor: panelData.labelColor,
      arrows: Array.isArray(panelData.arrows) ? panelData.arrows.map((annotation) => ({ ...annotation })) : [],
    };
  }

  // Serial number for remembering the import order.
  // "Restore the original order" just re-sorts by it ascending, so it is stored on the panel itself
  // rather than tied to the slot position (it travels with the panel when reordered).
  // It only increases and only the relative order matters. Gaps in numbering after a reset are harmless.
  let importSeqCounter = 0;

  function nextImportSeq() {
    importSeqCounter += 1;
    return importSeqCounter;
  }

  function createPanelFromFile(file, src) {
    return new Promise((resolve) => {
      const image = new Image();
      // Pre-decoding pixels with image.decode() was tried and removed: the decoded pixels are evicted from the
      // browser cache before drawing and decoded again at draw time, so it is slower (650 ms vs 390 ms for 9 images)
      image.onload = () => resolve({
        img: image,
        name: file.name,
        w: image.width,
        h: image.height,
        src,
        // importSeq (import order) is assigned by the caller (AppFileLoader) in file order.
        // Reads run in parallel, so assigning it here in completion order would disagree with that order
        colorMode: 'color',
        scale: 1,
        ox: 0,
        oy: 0,
        rotation: 0,
        arrows: [],
      });
      image.onerror = () => resolve(null);
      image.src = src;
      imageCache.set(src, image);
    });
  }

  function readFileAsDataURL(file) {
    return window.RuntimeBridge.readFileAsDataURL(file);
  }

  function readFileAsArrayBuffer(file) {
    return window.RuntimeBridge.readFileAsArrayBuffer(file);
  }

  async function readFileForImport(file) {
    if (window.TiffDecoder && window.TiffDecoder.isTiffFile(file)) {
      try {
        const buffer = await readFileAsArrayBuffer(file);
        const converted = window.TiffDecoder.renderToPngDataUrl(buffer);
        return { src: converted.src };
      } catch (error) {
        console.error(error);
        throw new Error(window.I18n.t('fileLoad.tiffImportError'));
      }
    }

    // Point at the file directly with a Blob URL. As a data URL (base64), the stringification ran serially
    // on the main thread, 35 ms per 4 MB image, 0.3 s for 9 images.
    // The URL is not released (revokeObjectURL): each history step holds src and needs it to restore images on Undo.
    // The original file stays until this page is closed (a data URL held the same amount as a string too)
    return { src: URL.createObjectURL(file) };
  }

  return {
    createPanelFromFile,
    extractImageFiles,
    extractImageFilesFromDataTransfer,
    extractImageFilesFromClipboard,
    getPanelImage,
    getPanelThumbnail,
    hasImageFileData,
    hydratePanel,
    nextImportSeq,
    normalizeImageFile,
    readFileAsArrayBuffer,
    readFileForImport,
    readFileAsDataURL,
    releasePanel,
  };
})();
