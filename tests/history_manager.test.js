const test = require('node:test');
const assert = require('node:assert/strict');

const historyCalls = [];
globalThis.window = {
  history: {
    replaceState: (state, _title, url) => historyCalls.push({ kind: 'replace', state, url }),
    pushState: (state, _title, url) => historyCalls.push({ kind: 'push', state, url }),
    back: () => historyCalls.push({ kind: 'back' }),
    forward: () => historyCalls.push({ kind: 'forward' }),
  },
  location: { href: 'http://localhost/' },
};
require('../src/core/history_manager.js');

function buildManager(initial = { value: 0 }) {
  let snapshot = initial;
  const log = [];
  const manager = window.HistoryManager.create({
    captureSnapshot: () => ({ ...snapshot }),
    applySnapshot: (next) => {
      snapshot = next;
      log.push({ kind: 'apply', value: next.value });
    },
    invalidateGeneratedOutput: () => log.push({ kind: 'invalidate' }),
    updateHistoryButtons: (state) => log.push({ kind: 'buttons', index: state.index, length: state.entries.length }),
  });
  return { manager, log, setSnapshot: (next) => { snapshot = next; } };
}

test('first commit seeds the entries with replaceState and index 0', () => {
  historyCalls.length = 0;
  const { manager, log } = buildManager();
  manager.commit();
  assert.equal(manager.canUndo(), false);
  assert.equal(manager.canRedo(), false);
  assert.equal(historyCalls[0].kind, 'replace');
  assert.deepEqual(historyCalls[0].state, { figureMakerHistoryIndex: 0 });
  assert.ok(log.some((entry) => entry.kind === 'invalidate'));
  assert.ok(log.some((entry) => entry.kind === 'buttons' && entry.index === 0 && entry.length === 1));
});

test('commit skips when serialized snapshot is unchanged', () => {
  const { manager, setSnapshot, log } = buildManager({ value: 1 });
  manager.commit();
  const before = log.length;
  manager.commit();
  setSnapshot({ value: 1 });
  manager.commit();
  assert.equal(log.length, before, 'no further invalidate/buttons calls when snapshot is identical');
});

test('commit pushes a new entry and enables undo when snapshot changes', () => {
  historyCalls.length = 0;
  const { manager, setSnapshot } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.commit();
  assert.equal(manager.canUndo(), true);
  assert.equal(manager.canRedo(), false);
  const pushed = historyCalls.find((call) => call.kind === 'push');
  assert.deepEqual(pushed.state, { figureMakerHistoryIndex: 1 });
});

test('commit truncates redo branch when committing after stepping back', () => {
  const { manager, setSnapshot } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.commit();
  setSnapshot({ value: 3 });
  manager.commit();
  manager.applyPopState({ state: { figureMakerHistoryIndex: 1 } });
  assert.equal(manager.canRedo(), true);
  setSnapshot({ value: 4 });
  manager.commit();
  assert.equal(manager.canRedo(), false, 'redo branch is dropped after a new commit');
});

test('undo and redo delegate to window.history when allowed', () => {
  historyCalls.length = 0;
  const { manager, setSnapshot } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.commit();
  manager.undo();
  assert.equal(historyCalls.at(-1).kind, 'back');
  manager.applyPopState({ state: { figureMakerHistoryIndex: 0 } });
  manager.redo();
  assert.equal(historyCalls.at(-1).kind, 'forward');
});

test('undo and redo are no-ops at the boundaries', () => {
  historyCalls.length = 0;
  const { manager } = buildManager();
  manager.commit();
  manager.undo();
  manager.redo();
  assert.ok(!historyCalls.some((call) => call.kind === 'back' || call.kind === 'forward'));
});

test('applyPopState restores the snapshot and suppresses re-entrant commits', () => {
  const { manager, setSnapshot, log } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.commit();
  log.length = 0;
  manager.applyPopState({ state: { figureMakerHistoryIndex: 0 } });
  assert.ok(log.some((entry) => entry.kind === 'apply' && entry.value === 1));
  assert.equal(manager.isApplying(), false, 'isApplying flag is released after restoration');
});

test('applyPopState ignores entries with no matching index', () => {
  const { manager, log } = buildManager();
  manager.commit();
  log.length = 0;
  manager.applyPopState({ state: {} });
  manager.applyPopState({ state: { figureMakerHistoryIndex: 99 } });
  assert.equal(log.length, 0);
});

test('applyPopState re-baselines the comparison to what the restore actually produced', () => {
  // Applying a snapshot can slightly change values for display reasons (e.g. positions recomputed for the
  // preview scale). Treating the commit right after as "changed" would lose Redo the moment Undo is pressed.
  let snapshot = { value: 1 };
  const manager = window.HistoryManager.create({
    captureSnapshot: () => ({ ...snapshot }),
    applySnapshot: (next) => { snapshot = { value: next.value, derived: next.value * 10 }; },
    invalidateGeneratedOutput: () => {},
    updateHistoryButtons: () => {},
  });
  manager.commit();
  snapshot = { value: 2 };
  manager.commit();
  manager.applyPopState({ state: { figureMakerHistoryIndex: 0 } });
  assert.equal(manager.canRedo(), true);
  manager.commit();
  assert.equal(manager.canRedo(), true, 'a commit right after undo must not truncate the redo branch');
});

test('serializeSnapshot decides what counts as a change, while the entry keeps the full snapshot', () => {
  let snapshot = { value: 1, selected: 0 };
  const applied = [];
  const manager = window.HistoryManager.create({
    captureSnapshot: () => ({ ...snapshot }),
    applySnapshot: (next) => { snapshot = { ...next }; applied.push(next); },
    invalidateGeneratedOutput: () => {},
    updateHistoryButtons: () => {},
    serializeSnapshot: ({ selected, ...rest }) => JSON.stringify(rest),
  });
  manager.commit();
  snapshot = { value: 1, selected: 2 };
  manager.commit();
  assert.equal(manager.canUndo(), false, 'a selection-only change is not an undo step');
  snapshot = { value: 2, selected: 2 };
  manager.commit();
  assert.equal(manager.canUndo(), true);
  manager.applyPopState({ state: { figureMakerHistoryIndex: 0 } });
  assert.equal(applied.at(-1).selected, 0, 'the restored entry still carries the selection it was saved with');
});

// So that a deferred commit does not capture a tentative state (live reorder preview),
// flush the scheduled commit just before entering the tentative state.
test('flush commits a pending scheduled change immediately and cancels the timer', async () => {
  const { manager, setSnapshot } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.schedule();
  manager.flush();
  assert.equal(manager.getState().entries.length, 2, 'the scheduled change is committed right away');
  assert.equal(manager.getState().entries[1].snapshot.value, 2);
  // Entering the tentative state now captures nothing: no commit is left scheduled
  setSnapshot({ value: 99 });
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(manager.getState().entries.length, 2, 'the cancelled timer does not capture the temporary state');
});

test('flush does nothing when no commit is scheduled', () => {
  const { manager, setSnapshot } = buildManager({ value: 1 });
  manager.commit();
  setSnapshot({ value: 2 });
  manager.flush();
  assert.equal(manager.getState().entries.length, 1, 'an unscheduled change is left for the caller to commit');
});
