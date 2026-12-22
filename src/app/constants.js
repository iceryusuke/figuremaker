// ============================================================================
// App constants
// ----------------------------------------------------------------------------
// Fixed values around the UI and the initial state are gathered here,
// so that `app.js` can concentrate on wiring and state management.
// ============================================================================

window.AppConstants = {
  LETTERS: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  MAX_PANEL_COUNT: 9,
  MAX_PANEL_IMAGE_SCALE: 10,
  MIN_PANEL_ROTATION: -90,
  MAX_PANEL_ROTATION: 90,
  PANEL_ROTATION_STEP: 0.5,
  MIN_STAGE_VIEW_SCALE: 0.25,
  DEFAULT_MAX_STAGE_VIEW_SCALE: 6,
  STAGE_VIEW_SCALE_HEADROOM: 1.25,
  // Number of count buttons and the number colors in the panel list. Keep the same length as MAX_PANEL_COUNT
  PANEL_COLORS: ['#1a4fff', '#e03030', '#18a058', '#e67e00', '#9b3fdb', '#0a8e9e', '#c2187a', '#546e7a', '#7b5a2a'],
};
