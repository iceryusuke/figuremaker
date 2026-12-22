const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;

// PanelIO / I18n depend on the DOM, so replace only the minimum needed for loading.
window.I18n = { t: (key) => key };
let importSeqCounter = 0;
window.PanelIO = {
  extractImageFiles: (fileList) => Array.from(fileList),
  readFileForImport: async (file) => ({ src: `src:${file.name}` }),
  // A file with delay finishes reading that much later (to check ordering of concurrent loads)
  createPanelFromFile: (file, src) => new Promise((resolve) => {
    setTimeout(() => resolve(file.broken ? null : { name: file.name, src }), file.delay || 0);
  }),
  nextImportSeq: () => { importSeqCounter += 1; return importSeqCounter; },
};

require('../src/features/import/app_file_loader.js');

function makeConfig({ slotCount, panels }) {
  const state = { panels: panels.slice(), selected: -1 };
  const notices = [];
  return {
    notices,
    state,
    config: {
      state,
      buildFigure: () => {},
      commitHistory: () => {},
      ensurePanelSlots: () => {},
      getFilledPanelCount: () => state.panels.filter(Boolean).length,
      getPanelSlotCount: () => slotCount,
      selectionState: { setSelectedPanel: () => {}, clearSelectedArrow: () => {} },
      setImportNotice: (notice) => notices.push(notice),
    },
  };
}

function files(...names) {
  return names.map((name) => ({ name }));
}

// ---------------------------------------------------------------------------
// Notice for files beyond the empty slots
// ---------------------------------------------------------------------------

// Files are read concurrently. They go in in the order selected, not the order they finish reading.
test('loadFiles keeps the file order and importSeq order even when later files finish first', async () => {
  const { config } = makeConfig({ slotCount: 3, panels: [] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFiles([{ name: 'slow.png', delay: 30 }, { name: 'mid.png', delay: 10 }, { name: 'fast.png' }]);

  assert.deepEqual(config.state.panels.map((panel) => panel.name), ['slow.png', 'mid.png', 'fast.png']);
  const seqs = config.state.panels.map((panel) => panel.importSeq);
  assert.ok(seqs[0] < seqs[1] && seqs[1] < seqs[2], `importSeq follows the file order: ${seqs}`);
});

test('loadFiles reports skipped files when every slot is filled', async () => {
  const { config, notices } = makeConfig({ slotCount: 1, panels: [{ name: 'first.png' }] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFiles(files('second.png'));

  assert.equal(notices.length, 1);
  assert.equal(notices[0]?.skippedCount, 1);
  assert.equal(notices[0]?.skippedReason, 'noSlot');
});

test('loadFiles reports only the overflow when some files fit', async () => {
  const { config, notices } = makeConfig({ slotCount: 2, panels: [] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFiles(files('a.png', 'b.png', 'c.png', 'd.png'));

  assert.equal(config.state.panels.filter(Boolean).length, 2);
  assert.equal(notices[0]?.skippedCount, 2);
  assert.equal(notices[0]?.skippedReason, 'noSlot');
});

test('loadFiles emits no notice when every file fits', async () => {
  const { config, notices } = makeConfig({ slotCount: 4, panels: [] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFiles(files('a.png', 'b.png'));

  assert.equal(notices[0], null);
});

test('loadFilesPrioritizingSelection reports skipped files', async () => {
  const { config, notices } = makeConfig({ slotCount: 1, panels: [{ name: 'first.png' }] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFilesPrioritizingSelection(files('a.png', 'b.png'), 0);

  assert.equal(notices[0]?.skippedCount, 2);
  assert.equal(notices[0]?.skippedReason, 'noSlot');
});

test('loadFilesIntoPanel reports the rest as a single-target skip', async () => {
  const { config, notices } = makeConfig({ slotCount: 4, panels: [] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFilesIntoPanel(files('a.png', 'b.png', 'c.png'), 1);

  assert.equal(config.state.panels[1]?.name, 'a.png');
  assert.equal(notices[0]?.skippedCount, 2);
  assert.equal(notices[0]?.skippedReason, 'singleTarget');
});

test('skipped files are counted alongside failed files', async () => {
  const { config, notices } = makeConfig({ slotCount: 1, panels: [] });
  const loader = window.AppFileLoader.create(config);

  await loader.loadFiles([{ name: 'broken.png', broken: true }, { name: 'b.png' }]);

  assert.equal(notices[0]?.failedImageCount, 1);
  assert.equal(notices[0]?.skippedCount, 1);
});

test('a TIFF that converts cleanly emits no notice (conversion is not something the user acts on)', async () => {
  const { config, notices } = makeConfig({ slotCount: 4, panels: [] });
  const loader = window.AppFileLoader.create(config);
  await loader.loadFiles([{ name: 'scan.tif', tiff: true }]);
  assert.equal(notices[0], null);
});
