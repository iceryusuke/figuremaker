// ============================================================================
// Rule table for the Chrome 88 compatibility check (part of `npm run check`, no browser needed)
// ----------------------------------------------------------------------------
// Some of the machines this tool has to run on are managed and never auto-update; Chrome 88
// (January 2021) is the oldest build supported. Two regressions of the "works in a current
// Chrome, breaks in 88" kind motivated this table:
//   - a vertical range input built with `writing-mode` (form controls support it from 119)
//   - a Promise passed to `ClipboardItem` (supported from 96)
// Both relied on someone remembering to check whether 88 has a feature before using it.
// This table finds features that arrived after 88 mechanically, to stop accidental use.
//
// Shape of a rule:
//   { id, kind: 'js' | 'css' | 'html', re: regular expression (applied line by line),
//     since: the Chrome version that introduced it, note: what to use instead / what to watch for,
//     sample: an example that must match (used by the self-test) }
//
// To use a feature on purpose, add a `chrome88-ok: reason` comment to that line.
// Example:  navigator.userAgentData?.platform || navigator.platform  // chrome88-ok: falls back to platform
// Always give the reason, so the next reader does not have to question the line.
//
// Add a sample with every new rule: tests/harness_compat_rules.test.js checks that each rule
// really matches its own sample, which keeps the regular expressions from rotting.
// Version numbers come from caniuse / MDN / chromestatus.
// ============================================================================

const MARKER = 'chrome88-ok:';
const TARGET_VERSION = 88;

const RULES = [
  // --- JavaScript --------------------------------------------------------
  { id: 'structuredClone', kind: 'js', re: /\bstructuredClone\s*\(/, since: 98,
    note: 'use JSON.parse(JSON.stringify(...)) or copy by hand', sample: 'const copy = structuredClone(state);' },
  { id: 'Array/String .at()', kind: 'js', re: /\.at\(/, since: 92,
    note: 'use arr[arr.length - 1]', sample: 'const last = panels.at(-1);' },
  { id: 'Object.hasOwn', kind: 'js', re: /\bObject\.hasOwn\s*\(/, since: 93,
    note: 'use Object.prototype.hasOwnProperty.call(obj, key)', sample: 'if (Object.hasOwn(obj, key)) {}' },
  { id: 'findLast / findLastIndex', kind: 'js', re: /\.findLast(Index)?\s*\(/, since: 97,
    note: 'use a reverse loop or [...arr].reverse().find()', sample: 'const p = list.findLast((x) => x.ok);' },
  { id: 'toSorted / toReversed / toSpliced / with', kind: 'js', re: /\.(toSorted|toReversed|toSpliced|with)\s*\(/, since: 110,
    note: 'copy first, e.g. [...arr].sort()', sample: 'const s = arr.toSorted();' },
  { id: 'Object.groupBy / Map.groupBy', kind: 'js', re: /\b(Object|Map)\.groupBy\s*\(/, since: 117,
    note: 'write it with reduce', sample: 'const g = Object.groupBy(items, (i) => i.kind);' },
  { id: 'Promise.withResolvers', kind: 'js', re: /\bPromise\.withResolvers\s*\(/, since: 119,
    note: 'use new Promise((resolve, reject) => ...)', sample: 'const { promise, resolve } = Promise.withResolvers();' },
  { id: 'Promise.try', kind: 'js', re: /\bPromise\.try\s*\(/, since: 128,
    note: 'use Promise.resolve().then(fn)', sample: 'Promise.try(run);' },
  { id: 'URL.canParse', kind: 'js', re: /\bURL\.canParse\s*\(/, since: 120,
    note: 'use try { new URL(...) } catch', sample: 'if (URL.canParse(text)) {}' },
  { id: 'Array.fromAsync', kind: 'js', re: /\bArray\.fromAsync\s*\(/, since: 121,
    note: 'collect with for await', sample: 'const all = await Array.fromAsync(gen);' },
  { id: 'crypto.randomUUID', kind: 'js', re: /\bcrypto\.randomUUID\s*\(/, since: 92,
    note: 'build one with crypto.getRandomValues', sample: 'const id = crypto.randomUUID();' },
  { id: 'AbortSignal.timeout', kind: 'js', re: /\bAbortSignal\.timeout\s*\(/, since: 103,
    note: 'use AbortController + setTimeout', sample: 'fetch(url, { signal: AbortSignal.timeout(500) });' },
  { id: 'Error cause', kind: 'js', re: /new\s+Error\s*\([^)]*\{\s*cause\b/, since: 93,
    note: '88 ignores the second argument (nothing breaks, but the cause is lost)', sample: "throw new Error('x', { cause: err });" },
  { id: 'class static block', kind: 'js', re: /\bstatic\s*\{/, since: 94,
    note: 'assign right after the class definition', sample: 'class A { static { A.ready = true; } }' },
  { id: '#private in obj', kind: 'js', re: /#\w+\s+in\s+/, since: 91,
    note: 'use try/catch or an ordinary property check', sample: 'return #x in other;' },
  { id: 'navigator.userAgentData', kind: 'js', re: /\buserAgentData\b/, since: 90,
    note: 'if `?.` handles its absence, mark the line with a reason', sample: 'const p = navigator.userAgentData.platform;' },
  { id: 'Promise passed to ClipboardItem', kind: 'js', re: /ClipboardItem\s*\([^)]*Promise/, since: 96,
    note: '88 throws a TypeError on construction. Wait for the Blob, then pass it (see copyImageBlob in runtime_bridge.js)',
    sample: "new ClipboardItem({ 'image/png': Promise.resolve(blob) });" },
  { id: 'navigator.share / canShare', kind: 'js', re: /\bnavigator\.(share|canShare)\s*\(/, since: 89,
    note: 'desktop Chrome supports it from 89', sample: 'navigator.share({ files });' },
  { id: 'EyeDropper', kind: 'js', re: /\bnew\s+EyeDropper\s*\(/, since: 95,
    note: 'no alternative; do not use', sample: 'const d = new EyeDropper();' },
  { id: 'ImageDecoder (WebCodecs)', kind: 'js', re: /\bnew\s+ImageDecoder\s*\(/, since: 94,
    note: 'use createImageBitmap / Image', sample: 'const dec = new ImageDecoder({ data, type });' },
  { id: 'canvas roundRect', kind: 'js', re: /\.roundRect\s*\(/, since: 99,
    note: 'draw rounded corners with arcTo', sample: 'ctx.roundRect(0, 0, 10, 10, 2);' },
  { id: 'element.checkVisibility', kind: 'js', re: /\.checkVisibility\s*\(/, since: 105,
    note: 'use getBoundingClientRect / offsetParent', sample: 'if (el.checkVisibility()) {}' },
  { id: 'input.showPicker', kind: 'js', re: /\.showPicker\s*\(/, since: 99,
    note: 'open it with click()', sample: 'input.showPicker();' },
  { id: 'popover API', kind: 'js', re: /\.(showPopover|hidePopover|togglePopover)\s*\(/, since: 114,
    note: 'toggle visibility yourself', sample: 'menu.showPopover();' },
  { id: 'element.inert', kind: 'js', re: /\.inert\s*=/, since: 102,
    note: 'use pointer-events / tabindex', sample: 'dialog.inert = true;' },
  { id: 'scheduler.postTask', kind: 'js', re: /\bscheduler\.postTask\s*\(/, since: 94,
    note: 'use setTimeout / requestIdleCallback', sample: 'scheduler.postTask(fn);' },
  { id: 'scrollend event', kind: 'js', re: /['"]scrollend['"]/, since: 114,
    note: 'use scroll with a debounce', sample: "el.addEventListener('scrollend', fn);" },
  { id: 'String isWellFormed / toWellFormed', kind: 'js', re: /\.(isWellFormed|toWellFormed)\s*\(/, since: 111,
    note: 'no alternative; do not use', sample: 'if (s.isWellFormed()) {}' },
  { id: 'Set operations', kind: 'js', re: /\.(union|intersection|difference|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\s*\(/, since: 122,
    note: 'write it with a loop', sample: 'const u = a.union(b);' },
  { id: 'style.translate / rotate / scale (individual transforms)', kind: 'js', re: /\.style\.(translate|rotate|scale)\s*=/, since: 104,
    note: 'combine them in style.transform', sample: "el.style.rotate = '90deg';" },

  // --- CSS ---------------------------------------------------------------
  { id: ':has()', kind: 'css', re: /:has\s*\(/, since: 105,
    note: 'toggle a class from JS', sample: '.row:has(.on) { color: red; }' },
  { id: 'container query', kind: 'css', re: /@container\b|[{;]\s*container(-type|-name)?\s*:/, since: 105,
    note: 'toggle a class from a ResizeObserver', sample: '.box { container-type: inline-size; }' },
  { id: '@layer', kind: 'css', re: /@layer\b/, since: 99,
    note: 'rely on source order and specificity', sample: '@layer base, ui;' },
  { id: '@scope', kind: 'css', re: /@scope\b/, since: 118,
    note: 'write out the parent selector', sample: '@scope (.card) { img { border: 0; } }' },
  { id: '@starting-style', kind: 'css', re: /@starting-style\b/, since: 117,
    note: 'add the class on the next frame', sample: '@starting-style { .x { opacity: 0; } }' },
  { id: 'color-mix()', kind: 'css', re: /\bcolor-mix\s*\(/, since: 111,
    note: 'write the mixed colour directly', sample: '.a { color: color-mix(in srgb, red, blue); }' },
  { id: 'oklch / oklab / lab / lch / hwb', kind: 'css', re: /\b(oklch|oklab|lab|lch|hwb)\s*\(/, since: 111,
    note: 'use rgb / hsl / hex', sample: '.a { color: oklch(70% 0.1 200); }' },
  { id: 'accent-color', kind: 'css', re: /[{;]\s*accent-color\s*:/, since: 93,
    note: 'use appearance:none and draw it yourself', sample: 'input { accent-color: #36f; }' },
  { id: 'new viewport units (dvh / svh / lvh ...)', kind: 'css', re: /\d(?:\.\d+)?(d|s|l)v(h|w|i|b|min|max)\b/, since: 108,
    note: 'use vh / vw', sample: '.stage { height: 100dvh; }' },
  { id: 'overflow: clip', kind: 'css', re: /overflow(-[xy])?\s*:\s*clip\b/, since: 90,
    note: 'use overflow: hidden', sample: '.a { overflow: clip; }' },
  { id: 'translate / rotate / scale properties (individual transforms)', kind: 'css', re: /[{;]\s*(translate|rotate|scale)\s*:/, since: 104,
    note: 'combine them in transform:', sample: '.a { rotate: 90deg; }' },
  { id: 'writing-mode (vertical form controls)', kind: 'css', re: /[{;]\s*writing-mode\s*:/, since: 119,
    note: 'vertical form controls such as range work from 119. For vertical text, mark the line with a reason (for the rotate(-90deg) approach see .pcslider-zoom in styles.css)',
    sample: 'input[type=range] { writing-mode: vertical-lr; }' },
  { id: 'text-wrap', kind: 'css', re: /[{;]\s*text-wrap\s*:/, since: 114,
    note: 'place the line breaks by hand', sample: 'h1 { text-wrap: balance; }' },
  { id: 'scrollbar-gutter', kind: 'css', re: /[{;]\s*scrollbar-gutter\s*:/, since: 94,
    note: 'reserve the width with overflow-y: scroll', sample: '.list { scrollbar-gutter: stable; }' },
  { id: 'scrollbar-width / scrollbar-color', kind: 'css', re: /[{;]\s*scrollbar-(width|color)\s*:/, since: 121,
    note: 'use ::-webkit-scrollbar', sample: '.list { scrollbar-width: thin; }' },
  { id: 'mask (unprefixed)', kind: 'css', re: /[{;]\s*mask(-[a-z]+)?\s*:/, since: 120,
    note: 'also write -webkit-mask', sample: '.icon { mask-image: url(a.svg); }' },
  { id: 'image-set() (unprefixed)', kind: 'css', re: /(^|[^-\w])image-set\s*\(/, since: 113,
    note: 'also write -webkit-image-set', sample: '.a { background: image-set(url(a.png) 1x); }' },
  { id: 'subgrid', kind: 'css', re: /\bsubgrid\b/, since: 117,
    note: 'define the nested grid separately', sample: '.a { grid-template-columns: subgrid; }' },
  { id: 'CSS nesting (&)', kind: 'css', re: /(^|[{;])\s*&/, since: 112,
    note: 'write flat selectors', sample: '.a { & .b { color: red; } }' },
  { id: '@media range syntax (<= >=)', kind: 'css', re: /@media[^{]*(<=|>=|<|>)/, since: 104,
    note: 'use min-width / max-width', sample: '@media (width >= 600px) { .a { color: red; } }' },
  { id: ':modal / :popover-open / :user-valid / :user-invalid', kind: 'css', re: /:(modal|popover-open|user-valid|user-invalid)\b/, since: 105,
    note: 'toggle a class', sample: 'dialog:modal { border: 0; }' },
  { id: 'anchor positioning', kind: 'css', re: /[{;]\s*(anchor-name|position-anchor|position-area|inset-area)\s*:|\banchor\s*\(/, since: 125,
    note: 'compute the position with getBoundingClientRect', sample: '.tip { position-anchor: --btn; }' },
  { id: 'transition-behavior', kind: 'css', re: /[{;]\s*transition-behavior\s*:/, since: 117,
    note: 'delay the display change from JS', sample: '.a { transition-behavior: allow-discrete; }' },

  // --- HTML --------------------------------------------------------------
  { id: 'popover attribute', kind: 'html', re: /\spopover(\s|=|>)/, since: 114,
    note: 'toggle visibility yourself', sample: '<div popover id="m"></div>' },
  { id: 'inert attribute', kind: 'html', re: /\sinert(\s|=|>)/, since: 102,
    note: 'use pointer-events / tabindex', sample: '<div inert></div>' },
  { id: '<search> element', kind: 'html', re: /<search[\s>]/, since: 118,
    note: 'use <form role="search">', sample: '<search><input></search>' },
  { id: 'fetchpriority attribute', kind: 'html', re: /\sfetchpriority=/, since: 101,
    note: 'it is only ignored, but do not depend on it', sample: '<img fetchpriority="high" src="a.png">' },
];

// Blank out comments without changing the line count (markers live in comments, so they are looked up in the original line).
function stripComments(source, kind) {
  const blank = (text) => text.replace(/[^\n]/g, '');
  if (kind === 'html') return source.replace(/<!--[\s\S]*?-->/g, blank);
  let out = source.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (kind === 'js') out = out.replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  return out;
}

function kindOf(filename) {
  if (/\.css$/.test(filename)) return 'css';
  if (/\.html?$/.test(filename)) return 'html';
  if (/\.(js|mjs|cjs)$/.test(filename)) return 'js';
  return null;
}

// Scan one file and return the matching lines. Lines carrying the marker are skipped.
function scanSource(source, kind) {
  const originalLines = source.split('\n');
  const strippedLines = stripComments(source, kind).split('\n');
  const hits = [];
  strippedLines.forEach((line, index) => {
    if (!line.trim()) return;
    if (originalLines[index].includes(MARKER)) return;
    for (const rule of RULES) {
      if (rule.kind !== kind) continue;
      if (rule.re.test(line)) {
        hits.push({ line: index + 1, id: rule.id, since: rule.since, note: rule.note, text: originalLines[index].trim() });
      }
    }
  });
  return hits;
}

module.exports = { RULES, MARKER, TARGET_VERSION, kindOf, scanSource, stripComments };
