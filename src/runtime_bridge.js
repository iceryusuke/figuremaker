// ============================================================================
// Runtime bridge helpers
// ----------------------------------------------------------------------------
// Gathers browser-dependent I/O and environment queries into a thin boundary.
// If the app is ever wrapped with something like Tauri, swapping this interface
// keeps the changes to the web core small.
// ============================================================================

window.RuntimeBridge = (() => {
  function getPreferredLanguages() {
    if (Array.isArray(navigator.languages) && navigator.languages.length) return navigator.languages;
    if (navigator.language) return [navigator.language];
    return [];
  }

  // Modifier key symbol for shortcut display: ⌘ on Apple platforms, Ctrl elsewhere.
  function getShortcutModifier() {
    const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ''; // chrome88-ok: userAgentData only exists from 90; `?.` falls back to platform when missing
    return /Mac|iPhone|iPad|iPod/i.test(platform) ? '⌘' : 'Ctrl';
  }

  // Settings kept on the device (currently only the UI language). localStorage survives closing the tab,
  // so the next browser session starts in the same language.
  // Images and project state are never stored there (the "do not save inside the tool" policy still holds).
  function getLocalItem(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function setLocalItem(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => resolve(event.target.result);
      reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
      reader.onabort = () => reject(new Error('File read was aborted'));
      reader.readAsDataURL(file);
    });
  }

  function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => resolve(event.target.result);
      reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
      reader.onabort = () => reject(new Error('File read was aborted'));
      reader.readAsArrayBuffer(file);
    });
  }

  function openFileSelection(input) {
    if (!input) return false;
    input.click();
    return true;
  }

  function clearFileSelection(input) {
    if (!input) return false;
    input.value = '';
    return true;
  }

  async function copyText(text) {
    if (typeof text !== 'string') return false;
    if (!navigator.clipboard?.writeText) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      return false;
    }
  }

  // Can a Promise<Blob> be put into ClipboardItem? Chrome supports it from 96, Safari from 13.1.
  // Older Chrome (e.g. 88 on managed machines that do not auto-update) only takes a Blob and throws a
  // TypeError as soon as it is given a Promise. Probe once here and remember the result.
  let clipboardTakesPromise = null;
  function canClipboardTakePromise() {
    if (clipboardTakesPromise === null) {
      try {
        // eslint-disable-next-line no-new
        new ClipboardItem({ 'text/plain': Promise.resolve(new Blob([''], { type: 'text/plain' })) }); // chrome88-ok: one-time probe for Promise support (96+). Older versions throw here and take the Blob path
        clipboardTakesPromise = true;
      } catch (error) {
        clipboardTakesPromise = false;
      }
    }
    return clipboardTakesPromise;
  }

  // Reason (error name) of the last copy failure. Shown on the button so it can be diagnosed without DevTools
  let lastCopyError = '';
  function getLastCopyError() {
    return lastCopyError;
  }

  // blob may be a Blob or a Promise<Blob>.
  // Where Promises are accepted, the Promise goes into ClipboardItem as is and navigator.clipboard.write is
  // called in the synchronous part of this function, satisfying Safari's user-gesture requirement.
  // Elsewhere (old Chrome), wait for the Blob before adding it (the original approach, which works in Chrome).
  async function copyImageBlob(blob, mimeType = 'image/png') {
    lastCopyError = '';
    if (!blob) return false;
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      lastCopyError = 'NoClipboardAPI';
      return false;
    }
    try {
      const data = canClipboardTakePromise() ? Promise.resolve(blob) : await blob;
      if (!data) return false;
      await navigator.clipboard.write([new ClipboardItem({ [mimeType]: data })]);
      return true;
    } catch (error) {
      lastCopyError = error?.name || 'Error';
      console.warn('Failed to copy image to clipboard.', error);
      return false;
    }
  }

  function downloadBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.download = filename;
    anchor.href = objectUrl;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  async function saveBlob({ blob, suggestedName, types }) {
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName,
          types,
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { cancelled: false, method: 'picker' };
      } catch (error) {
        if (error?.name === 'AbortError') {
          return { cancelled: true, method: 'picker' };
        }
        console.warn('Falling back to browser download because the save picker was unavailable.', error);
      }
    }

    downloadBlob(blob, suggestedName);
    return { cancelled: false, method: 'download' };
  }

  function saveExportBlob({ blob, filename, mimeType, description, extension }) {
    return saveBlob({
      blob,
      suggestedName: filename,
      types: [
        {
          description,
          accept: {
            [mimeType]: [extension],
          },
        },
      ],
    });
  }

  return {
    copyImageBlob,
    copyText,
    downloadBlob,
    getLastCopyError,
    clearFileSelection,
    getPreferredLanguages,
    getShortcutModifier,
    getLocalItem,
    openFileSelection,
    readFileAsArrayBuffer,
    readFileAsDataURL,
    saveExportBlob,
    saveBlob,
    setLocalItem,
  };
})();
