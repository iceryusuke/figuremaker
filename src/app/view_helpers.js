// ============================================================================
// App view helpers
// ----------------------------------------------------------------------------
// Gathers the small display-related helpers that used to live in `app.js`.
// Only handles DOM reflection and label display; kept apart from the wiring of the whole app.
// ============================================================================

window.AppViewHelpers = (() => {
  function getLabel({ DOM, LETTERS, state }, index) {
    if (state.count === 1 && index === 0) {
      const customLabel = DOM.lblSingle?.value?.trim();
      if (customLabel) return customLabel;
    }
    return LETTERS[index] || String(index + 1);
  }

  function getSlotLabel(index) {
    return String(index + 1);
  }

  function getLabelFont(DOM) {
    return DOM.lblFont.value;
  }

  function getLabelColor(value) {
    return value === 'white' ? '#fff' : value === 'black' ? '#000' : '#fbbf24';
  }

  function syncOptionChipGroup(picker, value) {
    if (!picker) return;
    picker.querySelectorAll('[data-value]').forEach((button) => {
      const active = button.dataset.value === value;
      button.classList.toggle('active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  function bindOptionChipGroup(picker, select) {
    if (!picker || !select) return;

    picker.querySelectorAll('[data-value]').forEach((button) => {
      button.addEventListener('click', () => {
        const nextValue = button.dataset.value;
        if (!nextValue || select.value === nextValue) return;
        select.value = nextValue;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    select.addEventListener('change', () => {
      syncOptionChipGroup(picker, select.value);
    });

    syncOptionChipGroup(picker, select.value);
  }

  function getDisplayPreviewGlyph() {
    return 'A';
  }

  function syncDisplayPreviewGlyph() {
    const glyph = getDisplayPreviewGlyph();
    document.querySelectorAll('.display-font-preview').forEach((element) => {
      element.textContent = glyph;
    });
    document.querySelectorAll('.display-size-preview').forEach((element) => {
      element.textContent = glyph;
    });
    document.querySelectorAll('.display-corner-glyph').forEach((element) => {
      element.textContent = glyph;
    });
  }

  function syncDisplayChipControls(DOM) {
    syncOptionChipGroup(DOM.lblFontPicker, DOM.lblFont.value);
    syncOptionChipGroup(DOM.lblColorPicker, DOM.lblColor.value);
    syncOptionChipGroup(DOM.lblSizePicker, DOM.lblSize.value);
    syncOptionChipGroup(DOM.lblPosPicker, DOM.lblPos.value);
    syncOptionChipGroup(DOM.bgColorPicker, DOM.bgColor.value);
    // Undo / Redo restores only the DPI value too, so sync the chips here (otherwise 600 would stay lit)
    syncOptionChipGroup(DOM.dpiPicker, DOM.dpiSel.value);
    syncDisplayPreviewGlyph();
  }

  function syncGapPxControls(DOM, value = DOM.gapPx.value) {
    const clamped = Math.max(0, Math.min(60, parseInt(value, 10) || 0));
    DOM.gapPx.value = String(clamped);
    if (DOM.gapPxInput) DOM.gapPxInput.value = String(clamped);
  }

  return {
    bindOptionChipGroup,
    getLabel,
    getLabelColor,
    getLabelFont,
    getSlotLabel,
    syncDisplayChipControls,
    syncGapPxControls,
  };
})();
