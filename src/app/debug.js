// ============================================================================
// App debug helpers
// ----------------------------------------------------------------------------
// Keeps the debug log and inspection API out of app.js,
// separating them from normal state management and rendering logic.
// ============================================================================

window.AppDebug = (() => {
  const DEBUG_STORAGE_KEY = 'figuremaker:debug';
  const DEBUG_LOG_STORAGE_KEY = 'figuremaker:debug:logs';

  function create({ state, getPanelSlotCount, getFilledPanelCount }) {
    const debugLogBuffer = [];

    function getPanelDebugSummary() {
      return state.panels.slice(0, getPanelSlotCount()).map((panel, index) => ({
        index,
        hasImage: !!panel,
        name: panel?.name || null,
      }));
    }

    function getStateSummary() {
      return {
        count: state.count,
        filledPanelCount: getFilledPanelCount(),
        layoutKey: state.layout?.key || null,
        selectedPanel: state.selected,
        selectedArrowId: state.selectedArrowId,
        panels: getPanelDebugSummary(),
      };
    }

    function syncPersistedDebugLogs() {
      try {
        window.localStorage.setItem(DEBUG_LOG_STORAGE_KEY, JSON.stringify(debugLogBuffer));
      } catch (error) {
        // Normal operation comes first in environments where localStorage is unavailable.
      }
    }

    function restorePersistedDebugLogs() {
      try {
        const raw = window.localStorage.getItem(DEBUG_LOG_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return;
        debugLogBuffer.length = 0;
        parsed.slice(-200).forEach((entry) => debugLogBuffer.push(entry));
      } catch (error) {
        // A corrupted log must not stop initialization.
      }
    }

    function isEnabled() {
      try {
        const query = new URLSearchParams(window.location.search);
        return query.get('debug') === '1' || window.localStorage.getItem(DEBUG_STORAGE_KEY) === '1';
      } catch (error) {
        return false;
      }
    }

    function pushLog(scope, message, details = null) {
      if (!isEnabled()) return;

      const entry = {
        time: new Date().toISOString(),
        scope,
        message,
        details,
      };

      debugLogBuffer.push(entry);
      if (debugLogBuffer.length > 200) debugLogBuffer.shift();
      syncPersistedDebugLogs();
      console.info(`[FigureMaker:${scope}] ${message}`, details || '');
    }

    function bindWindowEvents() {
      window.addEventListener('focus', () => {
        pushLog('window', 'focus', getStateSummary());
      });
      window.addEventListener('blur', () => {
        pushLog('window', 'blur', getStateSummary());
      });
      document.addEventListener('visibilitychange', () => {
        pushLog('window', 'visibility change', {
          visibilityState: document.visibilityState,
          state: getStateSummary(),
        });
      });
      window.addEventListener('pagehide', () => {
        pushLog('window', 'pagehide', getStateSummary());
      });
      window.addEventListener('beforeunload', () => {
        pushLog('window', 'beforeunload', getStateSummary());
      });
    }

    function installGlobalApi() {
      window.FigureMakerDebug = {
        clear() {
          debugLogBuffer.length = 0;
          syncPersistedDebugLogs();
        },
        async copyLogs() {
          const payload = JSON.stringify({
            logs: debugLogBuffer.slice(),
            state: getStateSummary(),
          }, null, 2);
          return window.RuntimeBridge.copyText(payload);
        },
        disable() {
          try {
            window.localStorage.removeItem(DEBUG_STORAGE_KEY);
          } catch (error) {
            // Normal operation comes first in environments where localStorage is unavailable.
          }
        },
        enable() {
          try {
            window.localStorage.setItem(DEBUG_STORAGE_KEY, '1');
          } catch (error) {
            // Normal operation comes first in environments where localStorage is unavailable.
          }
        },
        exportLogs() {
          const payload = JSON.stringify({
            logs: debugLogBuffer.slice(),
            state: getStateSummary(),
          }, null, 2);
          const blob = new Blob([payload], { type: 'application/json' });
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          window.RuntimeBridge.downloadBlob(blob, `figuremaker-debug-${timestamp}.json`);
        },
        getLogs() {
          return debugLogBuffer.slice();
        },
        getStateSummary() {
          return getStateSummary();
        },
        isEnabled() {
          return isEnabled();
        },
      };
    }

    function init() {
      restorePersistedDebugLogs();
      installGlobalApi();
    }

    return {
      bindWindowEvents,
      getStateSummary,
      init,
      pushLog,
    };
  }

  return { create };
})();
