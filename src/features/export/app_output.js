// ============================================================================
// App output helpers
// ============================================================================

window.AppOutput = (() => {
  // Differences between export formats. The clipboard is always PNG, since paste targets accept PNG.
  const OUTPUT_FORMATS = {
    png: { create: (canvas, dpi) => window.PngExport.createPngBlobWithDpi(canvas, dpi), descriptionKey: 'export.pngDescription', extension: '.png', mimeType: 'image/png' },
    jpeg: { create: (canvas, dpi) => window.PngExport.createJpegBlobWithDpi(canvas, dpi), descriptionKey: 'export.jpegDescription', extension: '.jpg', mimeType: 'image/jpeg' },
  };

  // Same weight as .pbadge in the preview (font-weight:800 in styles.css). Labels are right-aligned, so a different weight shifts the left edge
  const LABEL_FONT_WEIGHT = 800;

  function create(config) {
    let cachedCanvas = null;

    function getOutputDpi() {
      return parseInt(config.DOM.dpiSel.value, 10) || 300;
    }

    function getOutputFormat() {
      return OUTPUT_FORMATS[config.DOM.fmtSel.value] || OUTPUT_FORMATS.png;
    }

    function invalidateCachedOutput() {
      cachedCanvas = null;
    }

    function generateOutput() {
      if (!config.state.layout || !config.hasPanels()) return null;

      const metrics = config.getFigureMetrics();
      const { layout, totalWidth, totalHeight, backgroundColor } = metrics;
      const showLabel = config.DOM.showLabel.checked;
      const labelColor = config.DOM.lblColor.value;
      const labelSizeRatio = parseFloat(config.DOM.lblSize.value) || 0.08;
      // Same as the preview: one size for all panels, based on the short side of the smallest cell
      const labelFontSize = window.FigureLayout.getLabelFontSize(layout, 1, metrics, labelSizeRatio);
      const labelPlacement = window.FigureLayout.getLabelPlacement(config.DOM.lblPos.value, labelFontSize);

      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = totalWidth;
      finalCanvas.height = totalHeight;

      const context = finalCanvas.getContext('2d');
      context.fillStyle = backgroundColor;
      context.fillRect(0, 0, totalWidth, totalHeight);

      layout.cells.forEach((cell, index) => {
        const panel = config.state.panels[index];
        if (!panel) return;
        if (!Array.isArray(panel.arrows)) panel.arrows = [];

        const outputRect = window.FigureLayout.getCellRect(cell, 1, metrics);
        const previewRect = window.FigureLayout.getCellRect(cell, config.state.prevScale, metrics);
        const { x, y, width, height } = outputRect;
        const exportPanel = window.PanelTransform.clonePanelForDisplayRect(
          panel,
          previewRect.displayWidth,
          previewRect.displayHeight,
          width,
          height
        );

        context.save();
        context.beginPath();
        context.rect(x, y, width, height);
        context.clip();
        window.PanelRendering.drawPanelImage({
          applyGrayscale: config.applyGrayscale,
          context,
          height,
          offsetX: x,
          offsetY: y,
          panel: exportPanel,
          width,
        });
        panel.arrows.forEach((arrow) => {
          window.Annotations.normalizeAnnotation(arrow);
          window.Annotations.drawAnnotationOnCanvas(context, arrow, width, height, x, y, exportPanel);
        });
        context.restore();

        if (showLabel) {
          const { padding, alignRight, alignBottom } = labelPlacement;
          const labelX = Math.round(alignRight ? x + width - padding : x + padding);
          const labelY = Math.round(alignBottom ? y + height - padding - labelFontSize : y + padding);

          context.save();
          context.font = `${LABEL_FONT_WEIGHT} ${labelFontSize}px ${config.getLabelFont()}`;
          context.textAlign = alignRight ? 'right' : 'left';
          context.textBaseline = 'top';
          context.fillStyle = config.getLabelColor(panel.labelColor || labelColor);
          context.fillText(config.getLabel(index), labelX, labelY);
          context.restore();
        }
      });

      cachedCanvas = finalCanvas;
      return finalCanvas;
    }

    async function doDownload() {
      const canvas = cachedCanvas || generateOutput();
      if (!canvas) return;

      cachedCanvas = canvas;
      const format = getOutputFormat();
      const blob = await format.create(canvas, getOutputDpi());
      const result = await window.RuntimeBridge.saveExportBlob({
        blob,
        description: window.I18n.t(format.descriptionKey),
        extension: format.extension,
        filename: `Figure${format.extension}`,
        mimeType: format.mimeType,
      });
      if (result?.cancelled) return;
    }

    async function doCopy() {
      const canvas = cachedCanvas || generateOutput();
      if (!canvas) return false;

      cachedCanvas = canvas;
      // Safari requires the clipboard write to start in the synchronous part of the user gesture,
      // so the Promise is passed without waiting for the Blob. copyImageBlob handles the fallback for old Chrome.
      const blobPromise = window.PngExport.createPngBlobWithDpi(canvas, getOutputDpi());
      return window.RuntimeBridge.copyImageBlob(blobPromise, 'image/png');
    }

    return {
      doCopy,
      doDownload,
      generateOutput,
      getOutputDpi,
      invalidateCachedOutput,
    };
  }

  return {
    create,
  };
})();
