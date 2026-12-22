// ============================================================================
// Check the Chrome 88 compatibility rule table itself (self-test of the harness)
// ----------------------------------------------------------------------------
// "See it FAIL before fixing" applies to the harness too. If a rule's regex rots and matches nothing,
// `npm run check` would keep passing silently, so this checks that every rule
// catches its own sample and that markers and comments take effect.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert/strict');

const { RULES, MARKER, kindOf, scanSource } = require('../scripts/compat_rules.js');

test('every rule has a sample of its own kind that it catches', () => {
  for (const rule of RULES) {
    assert.ok(rule.sample, `${rule.id}: no sample`);
    assert.ok(['js', 'css', 'html'].includes(rule.kind), `${rule.id}: invalid kind`);
    assert.ok(Number.isInteger(rule.since) && rule.since > 88, `${rule.id}: since must be an integer greater than 88`);
    const hits = scanSource(rule.sample, rule.kind);
    assert.ok(hits.some((hit) => hit.id === rule.id), `${rule.id}: does not catch its own sample → ${rule.sample}`);
  }
});

test('a line carrying the marker is allowed', () => {
  const rule = RULES.find((entry) => entry.id === 'structuredClone');
  const source = `${rule.sample}  // ${MARKER} used deliberately in a test`;
  assert.deepEqual(scanSource(source, 'js'), []);
});

test('mentions inside comments are ignored, and line numbers stay correct', () => {
  const js = [
    '/* structuredClone(x) cannot be used here,',
    '   so copy by hand */',
    '// const y = structuredClone(x);',
    'const url = "http://example.test/"; // :// in a string does not break the line',
    'const copy = structuredClone(state);',
  ].join('\n');
  const hits = scanSource(js, 'js');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 5);
  assert.equal(hits[0].id, 'structuredClone');

  const css = '/* writing-mode: vertical-rl is from 119 */\n.a { color: red; }\n';
  assert.deepEqual(scanSource(css, 'css'), []);

  const html = '<!-- <div popover></div> -->\n<div class="ok"></div>\n';
  assert.deepEqual(scanSource(html, 'html'), []);
});

test('features that Chrome 88 already has are not flagged', () => {
  const js = [
    'a ??= b; c ||= d; e &&= f;',                       // logical assignment is 85
    'const v = obj?.deep?.value ?? 0;',                  // 80
    "const s = text.replaceAll('a', 'b');",             // 85
    'const r = await Promise.any(list);',                // 85
    'const ro = new ResizeObserver(() => {});',          // 64
    'await navigator.clipboard.write([item]);',          // 76
    'if (typeof window.showSaveFilePicker === "function") {}', // 86
    'const seg = new Intl.Segmenter("ja");',             // 87
  ].join('\n');
  assert.deepEqual(scanSource(js, 'js'), []);

  const css = [
    '.a { aspect-ratio: 1 / 1; inset: 0; gap: 8px; }',   // 88 / 87 / 84
    '.b:is(.c, .d):where(.e) { content-visibility: auto; }', // 88 / 85
    '.f:focus-visible { outline: 2px solid; }',          // 86
    '.g { transform: translate(-50%, -50%) rotate(-90deg); }',
    '.h { width: clamp(10px, 5vw, 40px); height: 100vh; }', // 79
    '@media (min-width: 600px) { .i { color: red; } }',
  ].join('\n');
  assert.deepEqual(scanSource(css, 'css'), []);

  const html = '<dialog open><input type="range" inputmode="numeric" enterkeyhint="done"></dialog>';
  assert.deepEqual(scanSource(html, 'html'), []);
});

test('kindOf maps file names to the rule kinds', () => {
  assert.equal(kindOf('src/ui/styles.css'), 'css');
  assert.equal(kindOf('index.html'), 'html');
  assert.equal(kindOf('src/app.js'), 'js');
  assert.equal(kindOf('src/types.d.ts'), null);
});
