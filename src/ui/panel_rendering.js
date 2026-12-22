// ============================================================================
// Panel rendering helpers
// ----------------------------------------------------------------------------
// Keeps image scale / offset calculation and panel image drawing out of the UI.
// Preview drawing and final PNG generation share the same path, to minimise visible differences.
// ============================================================================

window.PanelRendering = (() => {
  // For Gray panels, a grayscale canvas of the source image is made once per image and reused.
  // Previously every redraw (every mousemove while dragging) rebuilt a canvas at the zoomed size and
  // converted all of its pixels in JS, so it got slower the further you zoomed and the larger the image
  // was.
  // Converting at the source resolution lets drawImage handle both downscaling and upscaling. The luminance
  // formula is linear, so scale-then-convert and convert-then-scale agree to within rounding error.
  // The key is the img element: once a panel is removed and its img is unreferenced, the result is dropped too.
  const grayImageCache = new WeakMap();

  function getGrayImage(panel, applyGrayscale) {
    let gray = grayImageCache.get(panel.img);
    if (gray) return gray;
    gray = document.createElement('canvas');
    gray.width = Math.max(1, panel.img.naturalWidth || panel.w);
    gray.height = Math.max(1, panel.img.naturalHeight || panel.h);
    const context = gray.getContext('2d');
    context.drawImage(panel.img, 0, 0, gray.width, gray.height);
    applyGrayscale(context, gray.width, gray.height);
    grayImageCache.set(panel.img, gray);
    return gray;
  }

  function getPanelImageSource(panel, applyGrayscale) {
    return panel.colorMode === 'gray' ? getGrayImage(panel, applyGrayscale) : panel.img;
  }

  function drawPanelImage({
    context,
    panel,
    width,
    height,
    applyGrayscale,
    backgroundColor = '',
    offsetX = 0,
    offsetY = 0,
  }) {
    if (backgroundColor) {
      context.fillStyle = backgroundColor;
      context.fillRect(0, 0, width, height);
    }

    const imageRect = window.PanelTransform.getPanelImageRect(panel, width, height);
    const source = getPanelImageSource(panel, applyGrayscale);
    const rotation = window.PanelTransform.getPanelRotation(panel);

    context.save();
    // Use 'high' for Gray panels only (both preview and export). Chromium downscales an img element smoothly
    // regardless of this setting, but with a canvas source the default ('low') does not widen the filter,
    // so fine patterns turn into moire. Gray draws the converted canvas and hit exactly this (a 4000px image
    // of thin stripes exported at 1004px: pixel standard deviation Color 23 / Gray 84 -> Gray 27).
    // Color (img element) is left alone: 'high' changes nothing there and is only slower.
    // Idea from: PhotoCraft crates/algo/src/resample.rs (when downscaling, widen the filter support to 1/scale).
    if (source !== panel.img) context.imageSmoothingQuality = 'high';
    if (rotation) {
      // Rotate about the centre of the panel frame, matching the annotation transform (rotatePanelPoint).
      const pivotX = offsetX + (width / 2);
      const pivotY = offsetY + (height / 2);
      context.translate(pivotX, pivotY);
      context.rotate((rotation * Math.PI) / 180);
      context.translate(-pivotX, -pivotY);
    }
    context.drawImage(
      source,
      offsetX + imageRect.drawX,
      offsetY + imageRect.drawY,
      imageRect.scaledWidth,
      imageRect.scaledHeight
    );
    context.restore();

    return imageRect;
  }

  return {
    drawPanelImage,
  };
})();
